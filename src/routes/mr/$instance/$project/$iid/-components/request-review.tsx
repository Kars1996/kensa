import { useEffect, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useHotkeys } from 'react-hotkeys-hook';
import { FaUserPlus } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useHost } from '@/lib/hosts';
import { mergeRequestQuery } from '@/lib/queries';
import { onRequestReview } from '@/lib/request-review';
import { useShortcuts } from '@/lib/shortcuts';

import { COPY } from '@/constants';

import { ReviewerPicker } from './reviewers-section';

type Props = { instanceId: number; projectId: number; iid: number };

/**
 * The "Request review" button of the request header. It opens the reviewer picker. The shortcut and
 * the command menu open the same picker. It shows while the request is open and the host takes
 * reviewers. Kensa cannot tell beforehand whether the token may ask, so a refusal comes as a toast.
 */
export function RequestReviewButton({ instanceId, projectId, iid }: Props) {
  const [open, setOpen] = useState(false);
  const host = useHost(instanceId);
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const { keys, label } = useShortcuts();
  const available = Boolean(detail && detail.state === 'opened' && host.reviewers);
  useHotkeys(keys('requestReview'), () => setOpen(true), {
    enabled: available,
    preventDefault: true
  });
  useEffect(() => (available ? onRequestReview(() => setOpen(true)) : undefined), [available]);
  if (!detail || !available) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant='secondary' size='sm' data-tip={COPY.mr.people.requestReviewHint} />
        }
      >
        <FaUserPlus size={12} />
        <span className='@max-5xl:sr-only'>{COPY.mr.people.requestReview}</span>
        <kbd className='kbd-chip @max-5xl:hidden'>{label('requestReview')}</kbd>
      </PopoverTrigger>
      <PopoverContent align='end' className='w-80 p-0'>
        <ReviewerPicker
          detail={detail}
          host={host}
          instanceId={instanceId}
          projectId={projectId}
          iid={iid}
          onDone={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
