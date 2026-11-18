import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';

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
import { useReviewActions } from '@/hooks/use-review-actions';
import type { ReviewDecision } from '@/lib/ipc';
import { draftsQuery, mergeRequestQuery } from '@/lib/queries';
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
  const { submit } = useReviewActions(instanceId, projectId, iid);
  const canApprove = detail?.approvals?.userCanApprove && !detail.approvals.userHasApproved;
  const isOpen = detail?.state === 'opened';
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
      <Button size='sm' onClick={() => setOpen(true)}>
        {copy.submitReview}
        {drafts.length > 0 && (
          <span className='ml-1 rounded bg-black/20 px-1.5 text-xs tabular-nums'>
            {drafts.length}
          </span>
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className='sm:max-w-lg'>
          <DialogHeader>
            <DialogTitle>{copy.submitTitle}</DialogTitle>
            <DialogDescription>{copy.submitBody(drafts.length)}</DialogDescription>
          </DialogHeader>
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
