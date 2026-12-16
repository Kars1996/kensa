import { useEffect, useRef, useState } from 'react';

import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { listen } from '@tauri-apps/api/event';
import { open as pickFolder } from '@tauri-apps/plugin-dialog';
import { revealItemInDir } from '@tauri-apps/plugin-opener';

import { CloneDialog } from '@/components/global/clone-dialog';
import { toast } from '@/components/global/toaster';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useRefMark } from '@/hooks/use-ref-mark';
import { useSetting } from '@/hooks/use-setting';
import { closeWorkFlow, useWorkFlowState } from '@/hooks/use-work-flow';
import { mrKeyOf } from '@/lib/keys';
import type { WorkResult } from '@/lib/bindings.gen';
import { commands, describeError, type LocalRepo } from '@/lib/ipc';
import { issueDetailQuery } from '@/lib/issues-queries/detail';
import { useIssueActions } from '@/lib/issues-queries/mutations';
import { useIssueFixtures } from '@/lib/issues-queries/core';
import { instancesQuery, mergeRequestQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { findRepos } from '@/lib/work-flow';
import { cloneUrlFor, startedState, workOptionsFrom, type WorkTarget } from '@/lib/work-flow-model';

import { COPY, WORK_COPY } from '@/constants';

const copy = WORK_COPY.flow;

type Phase = 'form' | 'running' | 'dirty' | 'error';

/** The last few lines git printed while the branch moves, so a slow hook is not a silent wait. */
function useProgress(opId: string | null) {
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    if (!opId) return;
    let off: (() => void) | undefined;
    let cancelled = false;
    void listen<{ opId: string; lines: Array<{ text: string }> }>('git-progress', (event) => {
      if (event.payload.opId !== opId) return;
      setLines((old) => [...old, ...event.payload.lines.map((line) => line.text)].slice(-6));
    }).then((unlisten) => {
      if (cancelled) unlisten();
      else off = unlisten;
    });
    return () => {
      cancelled = true;
      off?.();
    };
  }, [opId]);
  return lines;
}

const targetKey = (target: WorkTarget) =>
  target.kind === 'request'
    ? `r:${mrKeyOf(target)}`
    : `i:${target.instanceId}:${target.id}`;

/** The dialog behind every "Work on this" button. Mount it once, in the root route. */
export function WorkFlowDialog() {
  const { open, target } = useWorkFlowState();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeWorkFlow()}>
      <DialogContent className='sm:max-w-[520px]'>
        {open && target && <Body key={targetKey(target)} target={target} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ target }: { target: WorkTarget }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const refMark = useRefMark();
  const fixtures = useIssueFixtures();
  const { update } = useIssueActions();
  const [checkoutMethod] = useSetting('checkoutMethod');
  const [worktreeFolder] = useSetting('worktreeFolder');
  const [workDirty] = useSetting('workDirty');
  const [template] = useSetting('workBranchTemplate');
  const [openEditorAfter] = useSetting('workOpenEditor');
  const [issueStart] = useSetting('workIssueStart');
  const [editor] = useSetting('editor');
  const [editorCommand] = useSetting('editorCommand');
  const [links, setLinks] = useSetting('projectRepoLinks');
  const { data: instances = [] } = useQuery(instancesQuery);
  const instance = instances.find((item) => item.id === target.instanceId);

  const found = useQuery({
    queryKey: ['work-repos', targetKey(target)],
    queryFn: () => findRepos(queryClient, target),
    staleTime: 0,
    gcTime: 0
  });
  const [forced, setForced] = useState<LocalRepo | null>(null);
  const [chosenRepo, setChosenRepo] = useState<number | null>(null);
  const repos = found.data?.repos ?? [];
  const repo = forced ?? repos.find((item) => item.id === chosenRepo) ?? repos[0] ?? null;

  // Issue: the detail gives linked requests, the states and who I am.
  const issueTarget = target.kind === 'issue' ? target : null;
  const { data: detail } = useQuery({
    ...issueDetailQuery(fixtures, target.instanceId, issueTarget?.id ?? 0),
    enabled: issueTarget !== null
  });
  const requestRows = useQueries({
    queries: (detail?.requests ?? [])
      .filter((request) => request.instanceId !== 0)
      .slice(0, 5)
      .map((request) => mergeRequestQuery(request.instanceId, request.projectId, request.iid))
  });
  const linked = requestRows.flatMap((query) => (query.data ? [query.data.row] : []));
  const [useBranchOf, setUseBranchOf] = useState<string | null>(null);
  const [startNew, setStartNew] = useState(false);
  const reuse = startNew ? null : (useBranchOf ?? linked[0]?.sourceBranch ?? null);

  const suggested = useQuery({
    queryKey: ['work-branch-name', issueTarget?.id, template],
    queryFn: () =>
      commands.workBranchName(
        template,
        issueTarget?.issueKind ?? '',
        String(issueTarget?.id ?? ''),
        issueTarget?.title ?? ''
      ),
    enabled: issueTarget !== null
  });
  const [typedName, setTypedName] = useState<string | null>(null);
  const name = typedName ?? suggested.data ?? '';
  const branch = target.kind === 'request' ? target.sourceBranch : (reuse ?? name);

  const inProgress = detail ? startedState(detail.states) : null;
  const [wantStart, setWantStart] = useState(issueStart !== 'off');
  const willStart =
    issueTarget !== null && inProgress !== null && issueStart !== 'off' && reuse === null
      ? issueStart === 'auto' || wantStart
      : false;

  const [phase, setPhase] = useState<Phase>('form');
  const [error, setError] = useState('');
  const [dirtyCount, setDirtyCount] = useState(0);
  const [opId, setOpId] = useState<string | null>(null);
  const lines = useProgress(opId);
  const [cloning, setCloning] = useState(false);
  const started = useRef(false);

  const finish = async (result: WorkResult) => {
    if (issueTarget && willStart && detail && inProgress) {
      try {
        await update.mutateAsync({
          issue: detail.issue,
          patch: { state: inProgress, assigneeId: { op: 'set', value: detail.me.id } },
          change: { state: inProgress, category: 'started', assignee: detail.me }
        });
      } catch {
        toast(copy.setInProgressFailed, { tone: 'error' });
      }
    }
    await queryClient.invalidateQueries({ queryKey: queryKeys.localRepos });
    await queryClient.invalidateQueries({ queryKey: queryKeys.overview(result.repoId) });
    closeWorkFlow();
    void navigate({ to: '/local/$repo/changes', params: { repo: String(result.repoId) } });
    const openEditor = () =>
      void commands
        .openInEditor(result.repoId, editor, editorCommand, null, null)
        .catch((failure: unknown) => toast(describeError(failure), { tone: 'error' }));
    if (openEditorAfter) openEditor();
    const notes = [
      result.stashed ? copy.stashedNote : '',
      result.created ? copy.createdNote('the default branch') : ''
    ].filter(Boolean);
    const headline = result.alreadyThere
      ? copy.already(result.branch)
      : result.worktree
        ? copy.readyWorktree(result.branch)
        : copy.ready(result.branch);
    toast([headline, ...notes].join(' '), {
      action: { label: copy.openEditor, run: openEditor },
      more: [{ label: copy.showFolder, run: () => void revealItemInDir(result.path) }]
    });
  };

  const run = async (dirty?: 'stash' | 'worktree' | 'switch') => {
    if (!repo || !branch.trim()) return;
    const id = `work-${Date.now()}`;
    setOpId(id);
    setPhase('running');
    try {
      const options = workOptionsFrom(
        { checkoutMethod, worktreeFolder, workDirty },
        copy.stashMessage(branch),
        dirty
      );
      const result =
        target.kind === 'issue' && reuse === null
          ? await commands.prepareWorkBranch(repo.id, name, id, options)
          : await commands.checkoutRequestBranch(repo.id, branch, id, options);
      if (result.status === 'needsDecision') {
        setDirtyCount(result.dirtyFiles);
        setPhase('dirty');
        return;
      }
      await finish(result);
    } catch (failure) {
      setError(describeError(failure));
      setPhase('error');
    }
  };

  // A request needs no form, so it starts as soon as its clone is known.
  useEffect(() => {
    if (target.kind !== 'request' || !repo || started.current || phase !== 'form') return;
    started.current = true;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo?.id]);

  const locate = async () => {
    const folder = await pickFolder({ directory: true });
    if (typeof folder !== 'string') return;
    try {
      const added = await commands.addLocalRepo(folder);
      if (target.kind === 'request') {
        setLinks({ ...links, [`${target.instanceId}:${target.projectPath}`]: added.id });
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.localRepos });
      setForced(added);
    } catch (failure) {
      setError(describeError(failure));
      setPhase('error');
    }
  };

  const title =
    target.kind === 'request'
      ? copy.titleRequest(target.sourceBranch)
      : copy.titleIssue(target.key);
  const cloneUrl =
    found.data?.cloneProject && instance
      ? cloneUrlFor(instance.kind, instance.baseUrl, found.data.cloneProject.projectPath)
      : undefined;
  const projectName = target.kind === 'request' ? target.projectPath : target.project;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className='truncate'>{target.title}</DialogDescription>
      </DialogHeader>

      {found.isPending && <p className='text-[13px] text-foreground-muted'>{copy.resolving}</p>}

      {found.isSuccess && !repo && phase === 'form' && (
        <div className='flex flex-col gap-3'>
          <p className='text-[13px] text-foreground-muted'>{copy.noClone(projectName)}</p>
          <div className='flex gap-2'>
            <Button size='sm' onClick={() => setCloning(true)}>
              {copy.cloneIt}
            </Button>
            <Button size='sm' variant='secondary' onClick={() => void locate()}>
              {copy.locateIt}
            </Button>
          </div>
        </div>
      )}

      {repo && phase === 'form' && target.kind === 'issue' && (
        <div className='flex flex-col gap-4'>
          {repos.length > 1 && !forced && (
            <SelectField
              aria-label={copy.cloneIt}
              value={repo.id}
              onValueChange={setChosenRepo}
              options={repos.map((item) => ({ value: item.id, label: item.name }))}
            />
          )}
          {linked.length > 0 && (
            <fieldset className='flex flex-col gap-1.5'>
              <legend className='mb-1 text-xs font-medium text-foreground-subtle'>
                {copy.linkedRequests}
              </legend>
              {linked.map((row) => (
                <ChoiceRow
                  key={`${row.instanceId}:${row.iid}`}
                  checked={reuse === row.sourceBranch}
                  onSelect={() => {
                    setStartNew(false);
                    setUseBranchOf(row.sourceBranch);
                  }}
                  title={copy.reuseRequest(refMark(row.instanceId, row.iid))}
                  detail={row.sourceBranch}
                />
              ))}
              <ChoiceRow
                checked={reuse === null}
                onSelect={() => setStartNew(true)}
                title={copy.newBranch}
                detail=''
              />
            </fieldset>
          )}
          {reuse === null && (
            <label className='flex flex-col gap-1.5'>
              <span className='text-xs font-medium text-foreground-subtle'>{copy.branchName}</span>
              <Input
                value={name}
                onChange={(event) => setTypedName(event.target.value)}
                className='font-mono'
              />
              <span className='text-xs text-foreground-subtle'>{copy.branchNameHint}</span>
            </label>
          )}
          {reuse === null && inProgress && issueStart === 'ask' && (
            <label className='flex cursor-pointer items-center gap-2 text-[13px]'>
              <input
                type='checkbox'
                checked={wantStart}
                onChange={(event) => setWantStart(event.target.checked)}
              />
              {copy.setInProgress(inProgress)}
            </label>
          )}
          {reuse === null && inProgress && issueStart === 'auto' && (
            <p className='text-xs text-foreground-subtle'>{copy.setInProgress(inProgress)}</p>
          )}
          <DialogFooter>
            <Button variant='ghost' onClick={closeWorkFlow}>
              {copy.cancel}
            </Button>
            <Button disabled={!branch.trim()} onClick={() => void run()}>
              {reuse === null ? copy.start : copy.checkout}
            </Button>
          </DialogFooter>
        </div>
      )}

      {phase === 'running' && (
        <div className='flex flex-col gap-3'>
          <p className='text-[13px] text-foreground-muted'>{copy.working}</p>
          {lines.length > 0 && (
            <pre className='max-h-28 overflow-hidden rounded-lg bg-inset p-2.5 font-mono text-[11.5px] leading-4 whitespace-pre-wrap text-foreground-muted'>
              {lines.join('\n')}
            </pre>
          )}
          <DialogFooter>
            <Button variant='ghost' onClick={() => opId && void commands.cancelGitOp(opId)}>
              {copy.cancelRun}
            </Button>
          </DialogFooter>
        </div>
      )}

      {phase === 'dirty' && (
        <div className='flex flex-col gap-3'>
          <p className='text-[13px] font-medium'>{copy.dirtyTitle}</p>
          <p className='text-[13px] text-foreground-muted'>{copy.dirtyBody(dirtyCount, branch)}</p>
          <div className='flex flex-col gap-1.5'>
            <ChoiceButton
              title={copy.stash}
              detail={copy.stashHint}
              onClick={() => void run('stash')}
            />
            <ChoiceButton
              title={copy.useWorktree}
              detail={copy.useWorktreeHint}
              onClick={() => void run('worktree')}
            />
            <ChoiceButton
              title={copy.switchAnyway}
              detail={copy.switchAnywayHint}
              onClick={() => void run('switch')}
            />
          </div>
          <DialogFooter>
            <Button variant='ghost' onClick={closeWorkFlow}>
              {copy.cancel}
            </Button>
          </DialogFooter>
        </div>
      )}

      {phase === 'error' && (
        <div className='flex flex-col gap-3'>
          <p className='text-[13px] font-medium text-negative'>{copy.failed}</p>
          <p className='text-[13px] [overflow-wrap:anywhere] text-foreground-muted'>{error}</p>
          <DialogFooter>
            <Button variant='ghost' onClick={closeWorkFlow}>
              {copy.close}
            </Button>
            <Button
              variant='secondary'
              onClick={() => {
                setPhase('form');
                started.current = false;
              }}
            >
              {COPY.issues.states.retry}
            </Button>
          </DialogFooter>
        </div>
      )}

      <CloneDialog
        open={cloning}
        onOpenChange={(next) => {
          setCloning(next);
          if (!next) void found.refetch();
        }}
        initialUrl={cloneUrl}
      />
    </>
  );
}

function ChoiceRow({
  checked,
  onSelect,
  title,
  detail
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  detail: string;
}) {
  return (
    <button
      type='button'
      role='radio'
      aria-checked={checked}
      onClick={onSelect}
      className={cn(
        'flex items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px] ring-1 ring-line transition-colors hover:bg-surface-1',
        checked && 'bg-surface-1 ring-line-strong'
      )}
    >
      <span
        className={cn(
          'size-3.5 shrink-0 rounded-full ring-1 ring-line-strong',
          checked && 'bg-foreground ring-foreground'
        )}
      />
      <span className='min-w-0 flex-1'>
        <span className='block'>{title}</span>
        {detail && (
          <span className='block truncate font-mono text-xs text-foreground-subtle'>{detail}</span>
        )}
      </span>
    </button>
  );
}

function ChoiceButton({
  title,
  detail,
  onClick
}: {
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      className='flex flex-col rounded-lg px-3 py-2 text-left ring-1 ring-line transition-colors hover:bg-surface-1'
    >
      <span className='text-[13px] font-medium'>{title}</span>
      <span className='text-xs text-foreground-subtle'>{detail}</span>
    </button>
  );
}
