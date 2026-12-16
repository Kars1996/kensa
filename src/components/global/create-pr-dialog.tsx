import { useEffect, useMemo, useRef, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FaArrowRight, FaCodeBranch, FaMagic } from 'react-icons/fa';

import { BranchPicker } from '@/components/global/create-pr/branch-picker';
import { ChangesCard } from '@/components/global/create-pr/changes-card';
import { ClosesPicker } from '@/components/global/create-pr/closes-picker';
import { LabelsPicker } from '@/components/global/create-pr/labels-picker';
import { PeoplePicker } from '@/components/global/create-pr/people-picker';
import { PILL, PrPillPicker, TogglePill } from '@/components/global/create-pr/pill-picker';
import { WorkItemsPicker } from '@/components/global/create-pr/work-items-picker';
import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Private } from '@/components/global/private';
import { SparkLabel } from '@/components/global/spark-label';
import { Button } from '@/components/ui/button';
import { Command, CommandGroup, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { closeCreatePr, useCreatePrState } from '@/hooks/use-create-pr';
import { useSetting } from '@/hooks/use-setting';
import { useAi } from '@/lib/ai';
import { prepareDiff } from '@/lib/ai-input';
import { JsonAnswerError, parseAnswer, validateJson } from '@/lib/ai-json';
import { buildPrPrompt, PR_SYSTEM, type PrTweak } from '@/lib/ai-pr';
import { PR_DRAFT_SCHEMA, type PrDraftAnswer } from '@/lib/ai-schemas';
import type { Issue, PrContext, RequestPerson } from '@/lib/bindings.gen';
import { HOSTS, type HostKind } from '@/lib/hosts';
import { commands, describeError } from '@/lib/ipc';
import { hashText } from '@/lib/hash';
import { useIssueSearch } from '@/lib/issues-queries/detail';
import {
  closingNumbers,
  defaultReviewers,
  deriveDescription,
  deriveTitle,
  draftKey,
  isExistingRequestError,
  reviewerKey,
  startTarget,
  startTemplate,
  toPrDraft,
  withClosingLine,
  workItemFromBranch
} from '@/lib/pr-create';
import { prContextQuery, prRangeQuery, prTemplatesQuery } from '@/lib/pr-queries';
import { statusQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';
import { keysLabel } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { AI_TOKENS, PR_COPY } from '@/constants';

const copy = PR_COPY.dialog;
const aiCopy = PR_COPY.ai;

/** The dialog that makes a pull or merge request for a branch of a local repo. */
export function CreatePrDialog() {
  const { open, request } = useCreatePrState();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeCreatePr()}>
      <DialogContent className='max-h-[calc(100vh-4rem)] gap-3 overflow-y-auto sm:max-w-3xl'>
        {open && request && (
          <PrLoader
            repoId={request.repoId}
            source={request.source}
            workItemId={request.workItemId}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PrLoader({
  repoId,
  source,
  workItemId
}: {
  repoId: number;
  source?: string;
  workItemId?: number;
}) {
  const context = useQuery(prContextQuery(repoId));
  const { data: status } = useQuery(statusQuery(repoId));
  if (context.isError) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{PR_COPY.command}</DialogTitle>
        </DialogHeader>
        <p className='text-[13px] leading-5 text-foreground-muted'>
          {describeError(context.error)}
        </p>
        <div className='flex justify-end'>
          <Button variant='ghost' onClick={closeCreatePr}>
            {copy.cancel}
          </Button>
        </div>
      </>
    );
  }
  if (!context.data || !status) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{PR_COPY.command}</DialogTitle>
        </DialogHeader>
        <div className='h-64 animate-pulse rounded-[14px] bg-surface-1' />
      </>
    );
  }
  const head = source ?? status.branch ?? context.data.sourceBranch ?? '';
  // Whether the branch is on the host: the checked out one has an upstream, another is in the remote list.
  const pushed =
    head === status.branch ? status.upstream !== null : context.data.branches.includes(head);
  const ahead = head === status.branch ? status.ahead : 0;
  return (
    <PrForm
      key={`${repoId}:${head}`}
      repoId={repoId}
      ctx={context.data}
      source={head}
      workItemId={workItemId}
      pushed={pushed}
      ahead={ahead}
    />
  );
}

type FormProps = {
  repoId: number;
  ctx: PrContext;
  source: string;
  workItemId?: number;
  pushed: boolean;
  ahead: number;
};

type AiState = { model: string; before: { title: string; description: string } | null };

function PrForm({ repoId, ctx, source, workItemId, pushed, ahead }: FormProps) {
  const host = HOSTS[ctx.kind as HostKind];
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const ai = useAi();

  const [strategy] = useSetting('prTargetStrategy');
  const [lastTargets, setLastTargets] = useSetting('prLastTarget');
  const [draftDefault] = useSetting('prDraftDefault');
  const [titleFrom] = useSetting('prTitleFrom');
  const [useTemplate] = useSetting('prUseTemplate');
  const [deleteDefault] = useSetting('prDeleteSource');
  const [squashDefault] = useSetting('prSquash');
  const [savedReviewers, setSavedReviewers] = useSetting('prDefaultReviewers');
  const [autoAssign] = useSetting('prAutoAssign');
  const [linkWork] = useSetting('prLinkWorkItems');
  const [openIn] = useSetting('prOpenIn');
  const [autoDescription] = useSetting('prAutoDescription');
  const [aiStyle] = useSetting('prAiStyle');
  const [aiLanguage] = useSetting('prAiLanguage');
  const [aiTestPlan] = useSetting('prAiTestPlan');
  const [aiNoFiles] = useSetting('prAiNoFileList');

  const lastKey = `${ctx.instanceId}:${ctx.projectPath}`;
  const [target, setTarget] = useState(() =>
    startTarget(strategy, ctx.defaultBranch, lastTargets[lastKey], ctx.branches, source)
  );
  const range = useQuery(prRangeQuery(repoId, target, source));
  const templates = useQuery(prTemplatesQuery(repoId));

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [version, setVersion] = useState(0);
  const [templateName, setTemplateName] = useState<string | null>(null);
  const [draft, setDraft] = useState(draftDefault);
  const [reviewers, setReviewers] = useState<RequestPerson[]>(() =>
    defaultReviewers(savedReviewers, ctx.instanceId, ctx.projectPath)
  );
  const [assignee, setAssignee] = useState<RequestPerson[]>([]);
  const [labels, setLabels] = useState<string[]>([]);
  const [squash, setSquash] = useState(squashDefault);
  const [deleteSource, setDeleteSource] = useState(deleteDefault);
  const [workItems, setWorkItems] = useState<Issue[]>([]);
  const [existing, setExisting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [aiState, setAiState] = useState<AiState | null>(null);
  const [writing, setWriting] = useState(false);

  // What the user typed or chose is never replaced by what Kensa fills in.
  const touched = useRef({ title: false, description: false, assignee: false });
  const programmatic = useRef('');
  const filled = useRef(false);
  const autoRan = useRef(false);

  // The issues the closing line of the description names, which the pills edit.
  const closes = closingNumbers(description);
  const commitsOldestFirst = useMemo(
    () => [...(range.data?.commits ?? [])].reverse(),
    [range.data]
  );

  // The work item a branch such as feat/1242-rate-limit names. Azure DevOps only.
  const branchItem = host.create.workItems
    ? (workItemId ?? (linkWork ? workItemFromBranch(source) : null))
    : null;
  const found = useIssueSearch(ctx.instanceId, String(branchItem ?? ''), branchItem !== null);
  const linkedFromBranch = useRef(false);
  useEffect(() => {
    if (found.exact && !linkedFromBranch.current) {
      linkedFromBranch.current = true;
      setWorkItems((items) =>
        items.some((item) => item.id === found.exact?.id) ? items : [...items, found.exact as Issue]
      );
    }
  }, [found.exact]);

  const setText = (text: string) => {
    programmatic.current = text;
    setDescription(text);
    setVersion((value) => value + 1);
  };

  // Fill the title and the description once the commits and templates are known.
  useEffect(() => {
    if (filled.current || !range.isSuccess || !templates.isSuccess) return;
    if (branchItem !== null && titleFrom === 'workItem' && found.pending) return;
    filled.current = true;
    if (!touched.current.title) {
      setTitle(
        deriveTitle({
          from: titleFrom,
          branch: source,
          commits: commitsOldestFirst,
          workItem: found.exact ? { key: found.exact.key, title: found.exact.title } : null
        })
      );
    }
    if (!touched.current.description) {
      const chosen = useTemplate ? startTemplate(templates.data) : null;
      setTemplateName(chosen?.name ?? null);
      setText(chosen ? chosen.body : deriveDescription(commitsOldestFirst));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.isSuccess, templates.isSuccess, found.pending]);

  // Assign the user when they asked for it. GitLab needs the id, which the member search gives.
  useEffect(() => {
    if (!autoAssign || !host.create.assignee) return;
    void commands
      .searchRequestPeople(ctx.instanceId, ctx.projectPath, ctx.me)
      .then((people) => {
        const me = people.find((person) => person.username.toLowerCase() === ctx.me.toLowerCase());
        if (me && !touched.current.assignee) setAssignee([me]);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const template = templates.data?.find((item) => item.name === templateName) ?? null;

  // The model's draft. It fills the fields, which stay editable, and nothing is sent.
  const writeWithAi = async (tweak: PrTweak = null, fresh = false) => {
    const data = range.data;
    if (!data || data.commits.length === 0) {
      setNotice(aiCopy.noChanges);
      return;
    }
    const diff = prepareDiff(queryClient, data.patch);
    if (diff.tooBig) {
      setNotice(diff.tooBig);
      return;
    }
    const key = draftKey({
      headSha: data.commits[0].sha,
      template: template ? hashText(template.body) : '',
      style: aiStyle,
      language: aiLanguage,
      testPlan: aiTestPlan,
      noFileList: aiNoFiles,
      tweak: `${tweak ?? ''}${workItems.map((item) => item.id).join(',')}`
    });
    if (fresh) ai.forget(key);
    setNotice(null);
    setWriting(true);
    try {
      const saved = tweak ? null : ai.cached(key);
      const old = saved ? parseAnswer(saved) : null;
      let answer =
        old && validateJson(old, PR_DRAFT_SCHEMA).length === 0 ? (old as PrDraftAnswer) : null;
      if (!answer) {
        answer = await ai.completeJson<PrDraftAnswer>({
          name: 'pr_draft',
          schema: PR_DRAFT_SCHEMA,
          maxTokens: AI_TOKENS.prDescription,
          system: PR_SYSTEM,
          prompt: buildPrPrompt({
            branch: source,
            target,
            commits: commitsOldestFirst,
            diff,
            template: template?.body ?? null,
            workItems: workItems.map((item) => ({ key: item.key, title: item.title })),
            style: aiStyle,
            language: aiLanguage,
            testPlan: aiTestPlan,
            noFileList: aiNoFiles,
            tweak,
            current: tweak ? { title, description } : null
          })
        });
        if (!tweak) ai.remember(key, JSON.stringify(answer));
      }
      const parsed = toPrDraft(answer);
      setAiState((previous) => ({
        model: ai.model,
        before: previous?.before ?? { title, description }
      }));
      setTitle(parsed.title);
      touched.current.title = true;
      setText(closes.length > 0 ? withClosingLine(parsed.description, closes) : parsed.description);
      touched.current.description = true;
    } catch (error) {
      setNotice(
        error instanceof JsonAnswerError
          ? aiCopy.unreadable
          : `${aiCopy.failed}: ${describeError(error)}`
      );
    } finally {
      setWriting(false);
    }
  };

  const canAi = ai.on('prDescription');
  useEffect(() => {
    if (!autoDescription || !canAi || autoRan.current || !filled.current) return;
    if (touched.current.title && touched.current.description) return;
    if (!range.data || range.data.commits.length === 0) return;
    // A tick later, so the draft starts after the fields were filled.
    const timer = setTimeout(() => {
      if (autoRan.current) return;
      autoRan.current = true;
      void writeWithAi();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.data, templates.isSuccess, found.pending, canAi]);

  const chooseTemplate = (name: string | null) => {
    const next = templates.data?.find((item) => item.name === name) ?? null;
    const empty = description.trim() === '';
    if (empty || description === template?.body) {
      setText(next?.body ?? '');
    } else if (next) {
      setText(`${description.replace(/\s+$/, '')}\n\n${next.body}`);
    }
    touched.current.description = !(empty || description === template?.body);
    setTemplateName(name);
  };

  const changeCloses = (numbers: number[]) => {
    setText(withClosingLine(description, numbers));
    // The line is the user's choice, so a later template or draft keeps it.
    touched.current.description = true;
  };

  const sameBranch = source === target;
  const missingBranch = source === '';
  const blocked = !pushed || sameBranch || missingBranch;
  const ready = title.trim() !== '' && !blocked;

  const create = useMutation({
    mutationFn: () =>
      commands.createMergeRequest(ctx.instanceId, ctx.projectPath, {
        sourceBranch: source,
        targetBranch: target,
        title: title.trim(),
        description,
        draft,
        reviewers: reviewers.map((person) => person.id),
        assignee: assignee[0]?.id ?? null,
        labels,
        squash,
        deleteSourceBranch: deleteSource,
        workItemIds: workItems.map((item) => item.id)
      }),
    onSuccess: async (created) => {
      setLastTargets({ ...lastTargets, [lastKey]: target });
      await queryClient.invalidateQueries({ queryKey: queryKeys.inbox });
      closeCreatePr();
      if (created.warnings.length > 0) {
        showError(`${copy.createdWithProblems}…`, created.warnings.join('\n'));
      }
      if (openIn === 'browser') {
        void openUrl(created.row.webUrl);
        return;
      }
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(created.row.instanceId),
          project: String(created.row.projectId),
          iid: String(created.row.iid)
        }
      });
    },
    onError: (error) => {
      const message = describeError(error);
      if (isExistingRequestError(message)) {
        setExisting(message);
        return;
      }
      setNotice(`${copy.failed}: ${message}`);
    }
  });

  const openExisting = useMutation({
    mutationFn: () => commands.findExistingRequest(ctx.instanceId, ctx.projectPath, source),
    onSuccess: async (row) => {
      if (!row) {
        setNotice(copy.existingFailed);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.inbox });
      closeCreatePr();
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(row.instanceId),
          project: String(row.projectId),
          iid: String(row.iid)
        }
      });
    },
    onError: (error) => setNotice(describeError(error))
  });

  // Ctrl+Enter in the editor reaches both the editor and the form before React renders again. A ref
  // stops the second call.
  const sending = useRef(false);
  const submit = () => {
    if (!ready || sending.current) return;
    sending.current = true;
    create.mutate(undefined, {
      onSettled: () => {
        sending.current = false;
      }
    });
  };
  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  };

  const request = host.request;
  const reviewerFooter = (selected: RequestPerson[]) => (
    <>
      <Button
        variant='ghost'
        size='sm'
        className='justify-start'
        disabled={selected.length === 0}
        onClick={() =>
          setSavedReviewers({
            ...savedReviewers,
            [reviewerKey(ctx.instanceId, ctx.projectPath)]: selected
          })
        }
      >
        {copy.saveForProject}
      </Button>
      <Button
        variant='ghost'
        size='sm'
        className='justify-start'
        disabled={selected.length === 0}
        onClick={() =>
          setSavedReviewers({ ...savedReviewers, [reviewerKey(ctx.instanceId)]: selected })
        }
      >
        {copy.saveForHost(host.label)}
      </Button>
    </>
  );

  return (
    <div className='flex min-w-0 flex-col gap-3' onKeyDown={onKey}>
      <DialogHeader>
        <DialogTitle className='flex items-center gap-2.5 text-[15px]'>
          {copy.title(request)}
          <span className='rounded-md bg-surface-2 px-1.5 py-0.5 text-xs font-normal text-foreground-muted'>
            {host.short}
          </span>
          <span className='min-w-0 truncate text-xs font-normal text-foreground-subtle'>
            <Private kind='path'>{ctx.projectPath}</Private>
          </span>
        </DialogTitle>
      </DialogHeader>

      <div className='flex flex-wrap items-center gap-2'>
        <span
          className={cn(PILL, 'cursor-default hover:text-foreground-muted')}
          aria-label={copy.source}
        >
          <FaCodeBranch size={11} />
          <span className='max-w-[240px] truncate font-medium text-foreground'>
            <Private kind='branch'>{source}</Private>
          </span>
        </span>
        <FaArrowRight size={10} className='text-foreground-subtle' />
        <BranchPicker
          repoId={repoId}
          value={target}
          exclude={source}
          branches={ctx.branches}
          onChange={setTarget}
        />
        {!ctx.online && <span className='text-xs text-foreground-subtle'>{copy.offline}</span>}
      </div>

      {!pushed && !missingBranch && (
        <p
          role='alert'
          className='rounded-[10px] bg-warning/10 px-3 py-2 text-[13px] leading-5 text-foreground-muted ring-1 ring-warning/25'
        >
          {copy.needsPush}
        </p>
      )}
      {pushed && ahead > 0 && (
        <p className='text-xs text-foreground-subtle'>
          {ahead} {ahead === 1 ? 'commit is' : 'commits are'} not pushed yet and will not be in the
          request.
        </p>
      )}
      {sameBranch && <p className='text-[13px] text-negative'>{copy.sameBranch}</p>}

      <Input
        autoFocus
        aria-label={copy.titleField}
        value={title}
        onChange={(event) => {
          touched.current.title = true;
          setTitle(event.target.value);
        }}
        placeholder={copy.titlePlaceholder}
        className='h-10 text-[15px] font-medium'
      />

      <div className='flex flex-col gap-2'>
        <div className='flex flex-wrap items-center gap-2'>
          {(templates.data?.length ?? 0) > 0 && (
            <PrPillPicker
              label={copy.template}
              width='w-64'
              trigger={<span>{templateName ?? copy.noTemplate}</span>}
            >
              {(close) => (
                <Command>
                  <CommandList>
                    <CommandGroup heading={copy.template}>
                      <CommandItem
                        value='__none'
                        onSelect={() => {
                          chooseTemplate(null);
                          close();
                        }}
                      >
                        {copy.noTemplate}
                      </CommandItem>
                      {templates.data?.map((item) => (
                        <CommandItem
                          key={item.path}
                          value={item.path}
                          onSelect={() => {
                            chooseTemplate(item.name);
                            close();
                          }}
                        >
                          {item.name}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              )}
            </PrPillPicker>
          )}
          <span className='flex-1' />
          {canAi && (
            <Button
              variant='secondary'
              size='sm'
              disabled={writing || !range.data || range.data.commits.length === 0}
              onClick={() => void writeWithAi(null, true)}
            >
              <FaMagic size={11} style={{ color: '#E58AD0' }} />
              {writing ? aiCopy.writing : aiCopy.write}
            </Button>
          )}
        </div>
        {aiState && (
          <div className='flex flex-wrap items-center gap-2 rounded-[10px] bg-surface-1 px-3 py-2 ring-1 ring-line'>
            <SparkLabel onDismiss={() => setAiState(null)}>
              {aiCopy.writtenBy(aiState.model)}
            </SparkLabel>
            <span className='flex-1' />
            {(
              [
                [aiCopy.regenerate, null],
                [aiCopy.shorter, 'shorter'],
                [aiCopy.moreDetail, 'detail']
              ] as const
            ).map(([label, tweak]) => (
              <Button
                key={label}
                variant='ghost'
                size='xs'
                disabled={writing}
                onClick={() => void writeWithAi(tweak, tweak === null)}
              >
                {label}
              </Button>
            ))}
            {aiState.before && (
              <Button
                variant='ghost'
                size='xs'
                disabled={writing}
                onClick={() => {
                  setTitle(aiState.before?.title ?? '');
                  setText(aiState.before?.description ?? '');
                  setAiState(null);
                }}
              >
                {aiCopy.undo}
              </Button>
            )}
          </div>
        )}
        <MarkdownEditor
          key={version}
          value={description}
          onChange={(markdown) => {
            if (markdown !== programmatic.current) touched.current.description = true;
            setDescription(markdown);
          }}
          instanceId={ctx.instanceId}
          projectId={0}
          projectPath={ctx.projectPath}
          placeholder={copy.descriptionPlaceholder}
          onModEnter={submit}
          className='max-h-64 min-h-32 overflow-y-auto'
        />
      </div>

      <div className='flex flex-wrap items-center gap-2'>
        <TogglePill on={draft} onChange={setDraft} label={copy.draft} hint={copy.draftHint} />
        <PeoplePicker
          label={copy.reviewers}
          emptyLabel={copy.reviewersNone}
          instanceId={ctx.instanceId}
          project={ctx.projectPath}
          needsQuery={ctx.kind === 'github'}
          selected={reviewers}
          multiple
          onChange={setReviewers}
          footer={reviewerFooter}
        />
        {host.create.assignee && (
          <PeoplePicker
            label={copy.assignee}
            emptyLabel={copy.unassigned}
            instanceId={ctx.instanceId}
            project={ctx.projectPath}
            needsQuery={ctx.kind === 'github'}
            selected={assignee}
            multiple={false}
            onChange={(people) => {
              touched.current.assignee = true;
              setAssignee(people);
            }}
          />
        )}
        {host.create.labels && (
          <LabelsPicker
            instanceId={ctx.instanceId}
            project={ctx.projectPath}
            selected={labels}
            onChange={setLabels}
          />
        )}
        {host.create.mergeOptions && (
          <>
            <TogglePill
              on={squash}
              onChange={setSquash}
              label={copy.squash}
              hint={copy.squashHint}
            />
            <TogglePill
              on={deleteSource}
              onChange={setDeleteSource}
              label={copy.deleteSource}
              hint={copy.deleteSourceHint}
            />
          </>
        )}
      </div>
      {!host.create.mergeOptions && (
        <p className='text-xs text-foreground-subtle'>{copy.mergeOnGithub}</p>
      )}
      {host.create.workItems ? (
        <WorkItemsPicker instanceId={ctx.instanceId} items={workItems} onChange={setWorkItems} />
      ) : (
        <ClosesPicker numbers={closes} onChange={changeCloses} />
      )}

      <ChangesCard range={range.data} pending={range.isPending} />

      {existing && (
        <div
          role='alert'
          className='flex flex-wrap items-center gap-3 rounded-[10px] bg-surface-1 px-3 py-2.5 text-[13px] leading-5 ring-1 ring-line-strong'
        >
          <span className='min-w-0 flex-1 text-foreground-muted'>
            {copy.exists} <span className='text-foreground-subtle'>{existing}</span>
          </span>
          <Button size='sm' disabled={openExisting.isPending} onClick={() => openExisting.mutate()}>
            {copy.openExisting}
          </Button>
        </div>
      )}
      {notice && (
        <p role='alert' className='text-[13px] leading-5 text-negative'>
          {notice}
        </p>
      )}

      <div className='flex items-center justify-end gap-2 pt-1'>
        <Button variant='ghost' onClick={closeCreatePr}>
          {copy.cancel}
        </Button>
        <Button disabled={!ready || create.isPending} onClick={submit}>
          {create.isPending ? copy.creating : copy.create(request)}
          <kbd className='ml-1 rounded bg-black/15 px-1 py-px font-sans text-[10px]'>
            {keysLabel('mod+enter')}
          </kbd>
        </Button>
      </div>
    </div>
  );
}
