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
import { draftsQuery, mergeRequestQuery } from '@/lib/queries';

import { COPY } from '@/constants';

type Props = { instanceId: number; projectId: number; iid: number };

const copy = COPY.review;

/** The review button for the header. It shows how many comments wait, and sends them all at once. */
export function SubmitReview({ instanceId, projectId, iid }: Props) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState('');
  const [approve, setApprove] = useState(false);
  const { data: drafts = [] } = useQuery(draftsQuery(instanceId, projectId, iid));
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const { submit } = useReviewActions(instanceId, projectId, iid);
  const canApprove = detail?.approvals?.userCanApprove && !detail.approvals.userHasApproved;
  const isOpen = detail?.state === 'opened';
  if (!isOpen) return null;

  const send = () =>
    submit.mutate(
      { summary, approve },
      {
        onSuccess: () => {
          setOpen(false);
          setSummary('');
          setApprove(false);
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
            placeholder={copy.summaryPlaceholder}
            rows={5}
            className='resize-none bg-well text-[13px]'
          />
          {canApprove && (
            <label className='flex items-center gap-2 text-[13px] text-foreground-muted'>
              <input
                type='checkbox'
                checked={approve}
                onChange={(event) => setApprove(event.target.checked)}
                className='size-3.5 accent-[#6ea8f7]'
              />
              {copy.approveToo}
            </label>
          )}
          <DialogFooter>
            <Button variant='ghost' onClick={() => setOpen(false)}>
              {COPY.mr.cancel}
            </Button>
            <Button
              disabled={submit.isPending || (drafts.length === 0 && !summary.trim() && !approve)}
              onClick={send}
            >
              {submit.isPending ? copy.submitting : copy.submit}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
