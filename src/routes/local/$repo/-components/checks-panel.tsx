import { useEffect, useRef, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { FaCheck, FaChevronDown, FaChevronUp, FaClock, FaTimes } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { openCreatePr } from '@/hooks/use-create-pr';
import { useOpenInEditor } from '@/hooks/use-open-in-editor';
import { useRepoActions } from '@/hooks/use-repo-actions';
import type { GitRun, ParsedChecks, RunState } from '@/lib/bindings.gen';
import {
  cancelRun,
  currentStep,
  dismissRun,
  formatElapsed,
  rerun,
  setPanelOpen,
  useGitRun,
  type GitOp,
  type LiveRun
} from '@/lib/git-runs';
import { commands } from '@/lib/ipc';
import { hooksQuery, statusQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY, PR_COPY } from '@/constants';

import { ChecksAi } from './checks-ai';
import { LocationList, OutputLog, StepList } from './checks-log';

const copy = COPY.gitChecks;

const OP_HOOKS: Record<string, string[]> = {
  commit: ['pre-commit', 'commit-msg', 'prepare-commit-msg'],
  push: ['pre-push']
};

type Tone = 'running' | 'ok' | 'bad' | 'neutral';

function describeFailure(result: GitRun) {
  const kind = result.failure ?? 'other';
  const op = result.op as GitOp;
  if (kind === 'hook') {
    return { title: copy.kinds.hook.title(result.hook, op), body: copy.kinds.hook.body[op] };
  }
  return copy.kinds[kind];
}

/** Read the output into steps and locations. While it runs, at most once a second. */
function useParsed(run: LiveRun, running: boolean) {
  const [parsed, setParsed] = useState<ParsedChecks | null>(null);
  const lastParse = useRef(0);
  const state: RunState = running
    ? 'running'
    : run.result?.outcome === 'passed'
      ? 'passed'
      : 'failed';
  useEffect(() => {
    const parse = () => {
      lastParse.current = Date.now();
      const text = run.lines.map((line) => line.text).join('\n');
      void commands
        .parseGitOutput(text, state)
        .then(setParsed)
        .catch(() => undefined);
    };
    const wait = state === 'running' ? Math.max(0, 1000 - (Date.now() - lastParse.current)) : 0;
    const timer = setTimeout(parse, wait);
    return () => clearTimeout(timer);
    // The lines array is shared and grows, so the version says when to read it again.
  }, [run.lines, run.version, state]);
  return parsed;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

function Spinner() {
  return (
    <span className='block size-3.5 animate-spin rounded-full border-2 border-info border-t-transparent' />
  );
}

function ConfirmDialog({
  open,
  title,
  body,
  confirm,
  destructive,
  onConfirm,
  onClose
}: {
  open: boolean;
  title: string;
  body: string;
  confirm: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant='ghost' onClick={onClose}>
            {copy.confirm.cancel}
          </Button>
          <Button variant={destructive ? 'destructive' : 'default'} onClick={onConfirm}>
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The drawer at the bottom of the repo page: live output of a commit, push or pull, and what to do when it fails. */
export function ChecksPanel({ repoId }: { repoId: number }) {
  const { run, open } = useGitRun(repoId);
  if (!run) return null;
  return <Panel key={run.id} repoId={repoId} run={run} open={open} />;
}

function Panel({ repoId, run, open }: { repoId: number; run: LiveRun; open: boolean }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const actions = useRepoActions(repoId);
  const openInEditor = useOpenInEditor(repoId);
  const { data: status } = useQuery(statusQuery(repoId));
  const { data: hooks } = useQuery(hooksQuery(repoId));
  const [skipAsk, setSkipAsk] = useState(false);
  const [forceAsk, setForceAsk] = useState(false);
  const [copied, setCopied] = useState(false);

  const result = run.result;
  const op = run.spec.op;
  const running = result === null && run.error === null;
  const now = useNow(running);
  const elapsed = (run.endedAt ?? now) - run.startedAt;
  const parsed = useParsed(run, running);
  const failed = !running && (run.error !== null || result?.outcome !== 'passed');
  const hookNames = (hooks?.hooks ?? []).filter((hook) => OP_HOOKS[op]?.includes(hook.name));

  let tone: Tone = 'neutral';
  let title = '';
  let body: string | null = null;
  if (running) {
    tone = 'running';
    const step = currentStep(run.lines);
    title = step ? `${copy.running[op]} ${step}` : copy.running[op];
  } else if (run.error !== null) {
    tone = 'bad';
    title = copy.outcome.couldNotStart;
    body = run.error;
  } else if (result?.outcome === 'passed') {
    tone = 'ok';
    title = copy.outcome.passed[op];
  } else if (result?.outcome === 'cancelled') {
    title = copy.outcome.cancelled;
  } else if (result?.outcome === 'timedOut') {
    tone = 'bad';
    title = copy.outcome.timedOut(Math.round(elapsed / 1000));
  } else if (result) {
    tone = 'bad';
    ({ title, body } = describeFailure(result));
  }

  // Files a hook rewrote after they were staged. Staging them again takes the fix into the commit.
  const changedByHooks =
    failed && op === 'commit'
      ? (status?.unstaged ?? [])
          .filter((entry) => run.spec.stagedBefore.includes(entry.path))
          .map((entry) => entry.path)
      : [];

  const kind = result?.failure ?? null;
  const timedOut = result?.outcome === 'timedOut';
  const retry = () => void rerun(queryClient, repoId, {});
  const pullThenPush = async (rebase: boolean) => {
    const pulled = await actions.pull.mutateAsync(rebase);
    if (pulled?.outcome === 'passed') await actions.push.mutateAsync({});
  };
  const copyOutput = () => {
    const text = run.lines.map((line) => line.text).join('\n');
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  const toneIcon =
    tone === 'running' ? (
      <Spinner />
    ) : tone === 'ok' ? (
      <FaCheck size={12} className='text-positive' />
    ) : tone === 'bad' ? (
      <FaTimes size={13} className='text-negative' />
    ) : (
      <FaClock size={12} className='text-foreground-subtle' />
    );

  return (
    <section
      aria-label={copy.ops[op]}
      className='flex max-h-[60%] shrink-0 flex-col border-t border-white/8 bg-background shadow-[0_-8px_24px_rgba(0,0,0,0.25)]'
    >
      <div className='flex h-10 shrink-0 items-center gap-2.5 px-3'>
        <span className='grid size-5 shrink-0 place-items-center'>{toneIcon}</span>
        <span className='shrink-0 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
          {copy.ops[op]}
        </span>
        <span className='min-w-0 flex-1 truncate text-[13px] font-medium'>{title}</span>
        <span className='shrink-0 font-mono text-xs text-foreground-subtle tabular-nums'>
          {running ? copy.elapsed(formatElapsed(elapsed)) : copy.took(formatElapsed(elapsed))}
        </span>
        {running && (
          <Button variant='secondary' size='sm' onClick={() => cancelRun(repoId)}>
            {copy.actions.cancel}
          </Button>
        )}
        <Button variant='ghost' size='sm' onClick={copyOutput}>
          {copied ? copy.actions.copied : copy.actions.copyOutput}
        </Button>
        <button
          type='button'
          aria-label={open ? copy.actions.collapse : copy.actions.expand}
          data-tip={open ? copy.actions.collapse : copy.actions.expand}
          onClick={() => setPanelOpen(repoId, !open)}
          className='grid size-7 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/6 hover:text-foreground'
        >
          {open ? <FaChevronDown size={11} /> : <FaChevronUp size={11} />}
        </button>
        {!running && (
          <button
            type='button'
            aria-label={copy.actions.close}
            data-tip={copy.actions.close}
            onClick={() => dismissRun(repoId)}
            className='grid size-7 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/6 hover:text-foreground'
          >
            <FaTimes size={12} />
          </button>
        )}
      </div>

      {open && (
        <div className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-3'>
          {failed && body && (
            <p className='text-[13px] leading-5 text-foreground-muted'>
              {body}
              {result?.exitCode != null && (
                <span className='ml-2 font-mono text-xs text-foreground-subtle'>
                  {copy.outcome.exit(result.exitCode)}
                </span>
              )}
            </p>
          )}
          {kind === 'identity' && (
            <pre className='rounded-[10px] bg-well px-3 py-2 font-mono text-[12px] ring-1 ring-white/6'>
              {copy.identityCommands}
            </pre>
          )}
          {failed && parsed?.missingCommand && (
            <p className='rounded-[10px] bg-warning/10 px-3 py-2 text-[13px] leading-5'>
              {copy.missingCommand(parsed.missingCommand)}
            </p>
          )}
          {result?.outcome === 'passed' && (
            <PassedSummary
              result={result}
              onCreatePr={() => openCreatePr({ repoId })}
              onOpenPr={() => actions.openPullRequest.mutate()}
            />
          )}
          {parsed && parsed.steps.length > 0 && <StepList steps={parsed.steps} />}
          {failed && parsed && parsed.locations.length > 0 && (
            <div className='flex flex-col gap-1'>
              <span className='text-xs text-foreground-subtle'>
                {copy.problems(parsed.errors, parsed.warnings)}
              </span>
              <LocationList
                locations={parsed.locations}
                onOpen={(path, line) => void openInEditor(path, line ?? undefined)}
              />
            </div>
          )}
          {changedByHooks.length > 0 && (
            <p className='text-[13px] leading-5 text-foreground-muted'>
              {copy.hookChanged(changedByHooks.length)}
            </p>
          )}

          {failed && !running && (
            <div className='flex flex-wrap items-center gap-2'>
              {changedByHooks.length > 0 && (
                <Button
                  size='sm'
                  onClick={() => void actions.stage.mutateAsync(changedByHooks).then(retry)}
                >
                  {copy.actions.stageAndRerun(changedByHooks.length)}
                </Button>
              )}
              {kind === 'noUpstream' && (
                <Button
                  size='sm'
                  onClick={() => void rerun(queryClient, repoId, { setUpstream: true })}
                >
                  {copy.actions.setUpstream}
                </Button>
              )}
              {(kind === 'rejected' || kind === 'diverged') && op === 'push' && (
                <>
                  <Button size='sm' onClick={() => void pullThenPush(false)}>
                    {copy.actions.pullThenPush}
                  </Button>
                  <Button variant='secondary' size='sm' onClick={() => void pullThenPush(true)}>
                    {copy.actions.pullRebaseThenPush}
                  </Button>
                </>
              )}
              {kind === 'diverged' && op === 'pull' && (
                <Button size='sm' onClick={() => void actions.pull.mutate(true)}>
                  {copy.actions.pullRebase}
                </Button>
              )}
              {changedByHooks.length === 0 && kind !== 'noUpstream' && kind !== 'protected' && (
                <Button
                  variant={kind === 'rejected' || kind === 'diverged' ? 'secondary' : 'default'}
                  size='sm'
                  onClick={retry}
                >
                  {copy.actions.rerun}
                </Button>
              )}
              {changedByHooks.length > 0 && (
                <Button variant='secondary' size='sm' onClick={retry}>
                  {copy.actions.rerun}
                </Button>
              )}
              {op !== 'pull' && (kind === 'hook' || timedOut) && (
                <Button variant='secondary' size='sm' onClick={() => setSkipAsk(true)}>
                  {copy.actions.skipHooks}
                </Button>
              )}
              {kind === 'rejected' && op === 'push' && (
                <Button variant='ghost' size='sm' onClick={() => setForceAsk(true)}>
                  {copy.actions.forceLease}
                </Button>
              )}
              {timedOut && (
                <Button
                  variant='ghost'
                  size='sm'
                  onClick={() => void navigate({ to: '/settings/editor' })}
                >
                  {copy.actions.raiseTimeout}
                </Button>
              )}
            </div>
          )}

          {failed && result && result.outcome === 'failed' && (
            <ChecksAi
              repoId={repoId}
              run={result}
              parsed={parsed}
              staged={run.spec.stagedBefore}
              hooks={hookNames.map((hook) => ({ name: hook.name, commands: hook.commands }))}
            />
          )}

          {result?.postOutput && (
            <div className='flex flex-col gap-1'>
              <span className='text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
                {copy.after.title}
              </span>
              <p className='text-xs text-foreground-subtle'>{copy.after.hint}</p>
              <pre className='overflow-x-auto rounded-[10px] bg-white/[0.035] px-3 py-2 font-mono text-[12px] ring-1 ring-white/8'>
                {result.postOutput}
              </pre>
            </div>
          )}

          <OutputLog
            lines={run.lines}
            version={run.version}
            className={cn(running || failed ? 'h-56' : 'h-32')}
          />
        </div>
      )}

      <ConfirmDialog
        open={skipAsk}
        title={copy.confirm.skipTitle(op)}
        body={copy.confirm.skipBody(
          op,
          hookNames.map((hook) => hook.name)
        )}
        confirm={copy.confirm.skipConfirm}
        onClose={() => setSkipAsk(false)}
        onConfirm={() => {
          setSkipAsk(false);
          void rerun(queryClient, repoId, { noVerify: true });
        }}
      />
      <ConfirmDialog
        open={forceAsk}
        title={copy.confirm.forceTitle}
        body={copy.confirm.forceBody}
        confirm={copy.confirm.forceConfirm}
        destructive
        onClose={() => setForceAsk(false)}
        onConfirm={() => {
          setForceAsk(false);
          void rerun(queryClient, repoId, { forceWithLease: true });
        }}
      />
    </section>
  );
}

/** What a finished operation did, in a sentence or two. */
function PassedSummary({
  result,
  onCreatePr,
  onOpenPr
}: {
  result: GitRun;
  onCreatePr: () => void;
  onOpenPr: () => void;
}) {
  const lines: string[] = [];
  if (result.op === 'commit' && result.sha) lines.push(copy.committed(result.sha.slice(0, 7)));
  if (result.op === 'push' && result.remote && result.branch) {
    lines.push(copy.pushed.commits(result.pushedCommits ?? 0, result.remote, result.branch));
    if (result.newBranch) lines.push(copy.pushed.newBranch);
    if (result.setUpstream) lines.push(copy.pushed.setUpstream(result.remote, result.branch));
  }
  if (lines.length === 0) return null;
  return (
    <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5'>
      <p className='text-[13px] leading-5 text-foreground-muted'>{lines.join(' ')}</p>
      {result.op === 'push' && (
        <>
          <Button size='sm' onClick={onCreatePr}>
            {PR_COPY.command}
          </Button>
          <Button variant='secondary' size='sm' onClick={onOpenPr}>
            {copy.actions.openPullRequest}
          </Button>
        </>
      )}
    </div>
  );
}
