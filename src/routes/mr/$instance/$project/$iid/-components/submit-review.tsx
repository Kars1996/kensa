import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useHotkeys } from 'react-hotkeys-hook';
import { FaCheck, FaRegCommentAlt, FaRegEdit } from 'react-icons/fa';

import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Toggle } from '@/components/global/toggle';
import { Button, buttonVariants } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useRefMark } from '@/hooks/use-ref-mark';
import { hostOf } from '@/lib/hosts';
import { commands, describeError, type ReviewDecision } from '@/lib/ipc';
import { fileNameOf } from '@/lib/paths';
import { draftsQuery, instancesQuery, mergeRequestQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';
import { useShortcuts } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { useMergeRequestActions } from '../-lib/use-merge-request-actions';
import { useReviewActions } from '../-lib/use-review-actions';

type Props = { instanceId: number; projectId: number; iid: number };

const copy = COPY.review;

/** The switch for GitLab's merge-when-the-pipeline-succeeds. It is only offered while a pipeline can still finish. */
function AutoMerge({ instanceId, projectId, iid }: Props) {
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const { data: instances = [] } = useQuery(instancesQuery);
  const { merge } = useMergeRequestActions(instanceId, projectId, iid);
  const off = useMutation({
    mutationFn: () => commands.cancelAutoMerge(instanceId, projectId, iid),
    onSuccess: (next) =>
      queryClient.setQueryData(queryKeys.mergeRequest(instanceId, projectId, iid), next),
    onError: (error) => showError(copy.autoMergeFailed, describeError(error))
  });
  const host = hostOf(instances.find((item) => item.id === instanceId));
  if (!detail || host.kind !== 'gitlab' || detail.state !== 'opened') return null;
  const waiting = detail.pipelineStatus === 'running' || detail.pipelineStatus === 'pending';
  const canTurnOn = waiting && !detail.row.hasConflicts;
  const busy = merge.isPending || off.isPending;
  return (
    <label
      data-tip={detail.autoMerge || canTurnOn ? copy.autoMergeHint : copy.autoMergeUnavailable}
      className={cn(
        'inline-flex h-8 items-center gap-2.5 rounded-[10px] px-3 text-[13px] text-foreground-muted ring-1 ring-line',
        !detail.autoMerge && !canTurnOn && 'opacity-60 @max-4xl:hidden'
      )}
    >
      <span className='@max-4xl:sr-only'>{copy.autoMerge}</span>
      <Toggle
        checked={detail.autoMerge}
        label={copy.autoMerge}
        onChange={(value) => {
          if (busy || (value && !canTurnOn)) return;
          if (value) {
            merge.mutate({
              squash: detail.squash,
              rebase: null,
              removeSourceBranch: detail.removeSourceBranch,
              whenPipelineSucceeds: true,
              // The host writes its own message here. The merge box is where it gets edited.
              commitMessage: null,
              sha: detail.headSha
            });
          } else {
            off.mutate();
          }
        }}
      />
    </label>
  );
}

/** The review buttons: auto-merge, finish the review in a popover, and approve. */
export function SubmitReview({ instanceId, projectId, iid }: Props) {
  const refMark = useRefMark();
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState('');
  const [uploading, setUploading] = useState(0);
  // A new key empties the editor once the review is sent.
  const [editorVersion, setEditorVersion] = useState(0);
  const [decision, setDecision] = useState<ReviewDecision>('comment');
  const { data: drafts = [] } = useQuery(draftsQuery(instanceId, projectId, iid));
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const { data: instances = [] } = useQuery(instancesQuery);
  const { submit, removeDraft } = useReviewActions(instanceId, projectId, iid);
  const { approve } = useMergeRequestActions(instanceId, projectId, iid);
  const { keys: shortcutKeys, label: shortcutLabelFor } = useShortcuts();
  const canApprove = detail?.approvals?.userCanApprove && !detail.approvals.userHasApproved;
  const isOpen = detail?.state === 'opened';
  const hostInfo = hostOf(instances.find((item) => item.id === instanceId));
  const host = hostInfo.label;
  useHotkeys(shortcutKeys('approve'), () => canApprove && approve.mutate(true), {
    enabled: Boolean(isOpen && canApprove)
  });
  if (!detail) return null;

  const options: Array<{ value: ReviewDecision; title: string; hint: string; tone: string }> = [
    {
      value: 'comment',
      title: copy.decisions.comment,
      hint: copy.decisions.commentHint,
      tone: 'ring-white/30'
    },
    ...(canApprove
      ? [
          {
            value: 'approve' as const,
            title: copy.decisions.approve,
            hint: copy.decisions.approveHint,
            tone: 'ring-positive/50 bg-positive/8'
          },
          ...(hostInfo.extraVotes
            ? [
                {
                  value: 'approveWithSuggestions' as const,
                  title: copy.decisions.approveWithSuggestions,
                  hint: copy.decisions.approveWithSuggestionsHint,
                  tone: 'ring-positive/50 bg-positive/8'
                }
              ]
            : [])
        ]
      : []),
    {
      value: 'requestChanges',
      title: hostInfo.extraVotes ? copy.decisions.waitForAuthor : copy.decisions.requestChanges,
      hint: hostInfo.extraVotes
        ? copy.decisions.waitForAuthorHint
        : copy.decisions.requestChangesHint,
      tone: 'ring-negative/50 bg-negative/8'
    },
    ...(hostInfo.extraVotes
      ? [
          {
            value: 'reject' as const,
            title: copy.decisions.reject,
            hint: copy.decisions.rejectHint,
            tone: 'ring-negative/50 bg-negative/8'
          }
        ]
      : [])
  ];
  const against = (value: ReviewDecision) => value === 'requestChanges' || value === 'reject';
  const approving = (value: ReviewDecision) =>
    value === 'approve' || value === 'approveWithSuggestions';
  // A review that does nothing has nothing to send.
  const empty = decision === 'comment' && drafts.length === 0 && !summary.trim();
  const send = () =>
    submit.mutate(
      { summary, decision },
      {
        onSuccess: () => {
          setOpen(false);
          setSummary('');
          setEditorVersion((value) => value + 1);
          setDecision('comment');
        }
      }
    );
  const params = { instance: String(instanceId), project: String(projectId), iid: String(iid) };

  return (
    <>
      <AutoMerge instanceId={instanceId} projectId={projectId} iid={iid} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'h-8 gap-2')}
        >
          <FaRegCommentAlt size={12} className='@max-4xl:hidden' />
          {copy.submitReview}
          {drafts.length > 0 && (
            <span
              aria-label={copy.pendingCount(drafts.length)}
              className='rounded-full bg-info/18 px-2 text-[11.5px] leading-[18px] text-[#9CC3FA] tabular-nums'
            >
              <span className='@max-4xl:hidden'>{copy.pendingCount(drafts.length)}</span>
              <span className='hidden @max-4xl:inline'>{drafts.length}</span>
            </span>
          )}
        </PopoverTrigger>
        <PopoverContent align='end' sideOffset={8} className='w-[440px] gap-3.5 rounded-2xl p-4'>
          <div className='flex items-baseline'>
            <h2 className='flex-1 text-[15px] font-semibold'>{copy.submitReview}</h2>
            <span className='font-mono text-xs text-foreground-muted'>
              {refMark(instanceId, iid)}
            </span>
          </div>
          <MarkdownEditor
            key={editorVersion}
            value=''
            onChange={setSummary}
            instanceId={instanceId}
            projectId={projectId}
            iid={iid}
            projectPath={detail.row.projectPath}
            placeholder={copy.summaryPlaceholder}
            onModEnter={() => !empty && !submit.isPending && send()}
            onUploading={setUploading}
          />
          {drafts.length > 0 && (
            <div className='flex flex-col'>
              <div className='flex h-7 items-center'>
                <span className='flex-1 eyebrow'>{copy.pendingTitle(drafts.length)}</span>
                <button
                  type='button'
                  disabled={removeDraft.isPending}
                  onClick={() => drafts.forEach((item) => removeDraft.mutate(item.id))}
                  className='text-xs text-foreground-muted transition-colors hover:text-foreground'
                >
                  {copy.discardAll}
                </button>
              </div>
              <ul className='max-h-44 overflow-y-auto'>
                {drafts.map((item) => {
                  const place = item.position?.newPath ?? item.position?.oldPath;
                  const line = item.position?.newLine ?? item.position?.oldLine;
                  return (
                    <li
                      key={item.id}
                      className='grid grid-cols-[110px_minmax(0,1fr)_28px] items-start gap-3 py-2 edge-b last:shadow-none'
                    >
                      <span className='truncate pt-0.5 font-mono text-xs text-foreground-subtle'>
                        {place
                          ? `${fileNameOf(place, place)}${line ? `:${line}` : ` · ${copy.fileDraft}`}`
                          : copy.general}
                      </span>
                      <span className='line-clamp-2 text-[13.5px] leading-5'>{item.body}</span>
                      {place ? (
                        <Link
                          to='/mr/$instance/$project/$iid/changes'
                          params={params}
                          search={{ file: place }}
                          onClick={() => setOpen(false)}
                          data-tip={copy.showComment}
                          aria-label={copy.showComment}
                          className='grid size-7 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-surface-2 hover:text-foreground'
                        >
                          <FaRegEdit size={12} />
                        </Link>
                      ) : (
                        <span />
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <div role='radiogroup' className='flex flex-col gap-2'>
            {options.map((option) => {
              const chosen = decision === option.value;
              return (
                <button
                  key={option.value}
                  type='button'
                  role='radio'
                  aria-checked={chosen}
                  onClick={() => setDecision(option.value)}
                  className={cn(
                    'flex items-start gap-3 rounded-xl px-3.5 py-3 text-left ring-1 ring-line transition-colors hover:bg-surface-1',
                    chosen && option.tone
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ring-1 ring-white/25',
                      chosen && against(option.value) && 'bg-negative/90 ring-negative',
                      chosen && approving(option.value) && 'bg-positive ring-positive',
                      chosen && option.value === 'comment' && 'bg-foreground ring-foreground'
                    )}
                  >
                    {chosen && <span className='size-2 rounded-full bg-well' />}
                  </span>
                  <span className='min-w-0'>
                    <span
                      className={cn(
                        'block text-[14px] font-medium',
                        chosen && against(option.value) && 'text-negative'
                      )}
                    >
                      {option.title}
                    </span>
                    <span className='block text-[13px] leading-5 text-foreground-muted'>
                      {option.hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className='flex items-center gap-3'>
            <p className='min-w-0 flex-1 text-[13px] leading-5 text-foreground-muted'>
              {copy.sentAs(host, drafts.length, Boolean(summary.trim()))}
            </p>
            <Button disabled={submit.isPending || uploading > 0 || empty} onClick={send}>
              {submit.isPending ? copy.submitting : copy.submit}
              <kbd className='ml-1 rounded bg-black/10 px-1 font-sans text-[11px] text-background'>
                ⌘↵
              </kbd>
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      {isOpen &&
        (detail.approvals?.userHasApproved ? (
          <Button
            variant='secondary'
            size='sm'
            className='h-8 text-positive'
            disabled={approve.isPending}
            data-tip={copy.takeBackApproval}
            onClick={() => approve.mutate(false)}
          >
            <FaCheck size={10} />
            {copy.approved}
          </Button>
        ) : (
          <Button
            size='sm'
            className='h-8'
            disabled={approve.isPending || !canApprove}
            data-tip={canApprove ? undefined : copy.cannotApprove}
            onClick={() => approve.mutate(true)}
          >
            <FaCheck size={10} />
            {copy.approveNow}
            <kbd className='ml-0.5 rounded bg-black/10 px-1 font-sans text-[11px] text-background @max-5xl:hidden'>
              {shortcutLabelFor('approve')}
            </kbd>
          </Button>
        ))}
    </>
  );
}
