import { useQuery } from '@tanstack/react-query';
import { FaArrowRight, FaCodeBranch, FaMagic } from 'react-icons/fa';

import { BranchPicker } from '@/components/global/create-pr/branch-picker';
import { ChangesCard } from '@/components/global/create-pr/changes-card';
import { ClosesPicker } from '@/components/global/create-pr/closes-picker';
import { LabelsPicker } from '@/components/global/create-pr/labels-picker';
import { PeoplePicker } from '@/components/global/create-pr/people-picker';
import { PILL, PrPillPicker, TogglePill } from '@/components/global/create-pr/pill-picker';
import { usePrForm, type FormProps } from '@/components/global/create-pr/use-pr-form';
import { WorkItemsPicker } from '@/components/global/create-pr/work-items-picker';
import { Private } from '@/components/global/private';
import { SparkLabel } from '@/components/global/spark-label';
import { Button } from '@/components/ui/button';
import { Command, CommandGroup, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { closeCreatePr, useCreatePrState } from '@/hooks/use-create-pr';
import type { RequestPerson } from '@/lib/bindings.gen';
import { describeError } from '@/lib/ipc';
import { reviewerKey } from '@/lib/pr-create';
import { prContextQuery } from '@/lib/pr-queries';
import { statusQuery } from '@/lib/queries';
import { keysLabel } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { PR_COPY } from '@/constants';

import { MarkdownEditor } from './markdown-editor';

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

function PrForm(props: FormProps) {
  const { repoId, ctx, source, pushed, ahead } = props;
  const {
    host,
    savedReviewers,
    setSavedReviewers,
    target,
    setTarget,
    range,
    templates,
    title,
    setTitle,
    description,
    version,
    templateName,
    draft,
    setDraft,
    reviewers,
    setReviewers,
    assignee,
    labels,
    setLabels,
    squash,
    setSquash,
    deleteSource,
    setDeleteSource,
    workItems,
    setWorkItems,
    existing,
    notice,
    aiState,
    setAiState,
    writing,
    editTitle,
    editDescription,
    editAssignee,
    closes,
    setText,
    writeWithAi,
    canAi,
    chooseTemplate,
    changeCloses,
    sameBranch,
    missingBranch,
    ready,
    create,
    openExisting,
    submit,
    setUploading,
    onKey
  } = usePrForm(props);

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
        onChange={(event) => editTitle(event.target.value)}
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
          onChange={editDescription}
          instanceId={ctx.instanceId}
          projectId={0}
          projectPath={ctx.projectPath}
          placeholder={copy.descriptionPlaceholder}
          onModEnter={submit}
          onUploading={setUploading}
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
            onChange={editAssignee}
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
