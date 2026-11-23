import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useHotkeys } from 'react-hotkeys-hook';
import { FaCheck } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useMergeRequestActions } from '@/hooks/use-merge-request-actions';
import { useReviewActions } from '@/hooks/use-review-actions';
import type { ReviewDecision } from '@/lib/ipc';
import { draftsQuery, mergeRequestQuery } from '@/lib/queries';
import { useShortcuts } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

type Props = { instanceId: number; projectId: number; iid: number };

const copy = COPY.review;

/** The review button for the header. It shows how many comments wait, and sends them all at once. */
export function SubmitReview({ instanceId, projectId, iid }: Props) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState('');
  const [decision, setDecision] = useState<ReviewDecision>('comment');
  const { data: drafts = [] } = useQuery(draftsQuery(instanceId, projectId, iid));
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const { submit, removeDraft } = useReviewActions(instanceId, projectId, iid);
  const { approve } = useMergeRequestActions(instanceId, projectId, iid);
  const { keys: shortcutKeys, label: shortcutLabelFor } = useShortcuts();
  const canApprove = detail?.approvals?.userCanApprove && !detail.approvals.userHasApproved;
  const isOpen = detail?.state === 'opened';
  useHotkeys(shortcutKeys('approve'), () => canApprove && approve.mutate(true), {
    enabled: Boolean(isOpen && canApprove)
  });
  if (!isOpen) return null;

  const options: Array<{ value: ReviewDecision; title: string; hint: string }> = [
    { value: 'comment', title: copy.decisions.comment, hint: copy.decisions.commentHint },
    ...(canApprove
      ? [
          {
            value: 'approve' as const,
            title: copy.decisions.approve,
            hint: copy.decisions.approveHint
          }
        ]
      : []),
    {
      value: 'requestChanges',
      title: copy.decisions.requestChanges,
      hint: copy.decisions.requestChangesHint
    }
  ];
  // A review that does nothing has nothing to send.
  const empty = decision === 'comment' && drafts.length === 0 && !summary.trim();

  const send = () =>
    submit.mutate(
      { summary, decision },
      {
        onSuccess: () => {
          setOpen(false);
          setSummary('');
          setDecision('comment');
        }
      }
    );

  return (
    <>
      {detail?.approvals?.userHasApproved ? (
        <Button
          variant='secondary'
          size='sm'
          className='order-2 h-8 text-positive'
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
          className='order-2 h-8'
          disabled={approve.isPending || !canApprove}
          data-tip={canApprove ? undefined : copy.cannotApprove}
          onClick={() => approve.mutate(true)}
        >
          <FaCheck size={10} />
          {copy.approveNow}
          <kbd className='ml-0.5 rounded bg-black/10 px-1 font-sans text-[11px] text-[#141413]'>
            {shortcutLabelFor('approve')}
          </kbd>
        </Button>
      )}
      <Button variant='secondary' size='sm' className='order-1 h-8' onClick={() => setOpen(true)}>
        {copy.submitReview}
        {drafts.length > 0 && (
          <span className='rounded-full bg-info/18 px-1.5 text-[11px] text-[#9CC3FA] tabular-nums'>
            {copy.pendingCount(drafts.length)}
          </span>
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className='sm:max-w-lg'>
          <DialogHeader>
            <DialogTitle>{copy.submitTitle}</DialogTitle>
            <DialogDescription>{copy.submitBody(drafts.length)}</DialogDescription>
          </DialogHeader>
          {drafts.length > 0 && (
            <div className='flex flex-col gap-1.5'>
              <div className='flex items-center'>
                <span className='text-xs font-medium text-foreground-muted'>
                  {copy.pendingTitle(drafts.length)}
                </span>
                <span className='flex-1' />
                <Button
                  variant='ghost'
                  size='xs'
                  disabled={removeDraft.isPending}
                  onClick={() => drafts.forEach((item) => removeDraft.mutate(item.id))}
                >
                  {copy.discardAll}
                </Button>
              </div>
              <ul className='max-h-32 divide-y divide-white/6 overflow-y-auto rounded-lg bg-well ring-1 ring-white/7'>
                {drafts.map((item) => {
                  const place = item.position?.newPath ?? item.position?.oldPath;
                  const line = item.position?.newLine ?? item.position?.oldLine;
                  return (
                    <li key={item.id} className='flex gap-2 px-3 py-1.5 text-xs'>
                      <span className='w-36 shrink-0 truncate font-mono text-foreground-subtle'>
                        {place
                          ? `${place.split('/').pop()}${line ? `:${line}` : ''}`
                          : copy.general}
                      </span>
                      <span className='truncate text-foreground-muted'>
                        {item.body.split(/\r?\n/)[0]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <Textarea
            autoFocus
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                (event.ctrlKey || event.metaKey) &&
                !empty &&
                !submit.isPending
              ) {
                event.preventDefault();
                send();
              }
            }}
            placeholder={copy.summaryPlaceholder}
            rows={4}
            className='resize-none bg-well text-[13px]'
          />
          <div role='radiogroup' className='flex flex-col gap-1.5'>
            {options.map((option) => (
              <button
                key={option.value}
                type='button'
                role='radio'
                aria-checked={decision === option.value}
                onClick={() => setDecision(option.value)}
                className={cn(
                  'flex items-start gap-3 rounded-lg px-3 py-2.5 text-left ring-1 ring-white/8 transition-colors hover:bg-white/3',
                  decision === option.value && 'bg-white/4 ring-white/20'
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 grid size-4 shrink-0 place-items-center rounded-full ring-1 ring-white/25',
                    decision === option.value && 'ring-info'
                  )}
                >
                  {decision === option.value && <span className='size-2 rounded-full bg-info' />}
                </span>
                <span className='min-w-0'>
                  <span className='block text-[13px] font-medium'>{option.title}</span>
                  <span className='block text-xs leading-4 text-foreground-subtle'>
                    {option.hint}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setOpen(false)}>
              {COPY.mr.cancel}
            </Button>
            <Button disabled={submit.isPending || empty} onClick={send}>
              {submit.isPending ? copy.submitting : copy.submit}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
