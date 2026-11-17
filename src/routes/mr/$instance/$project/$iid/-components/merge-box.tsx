import { useState } from 'react';

import { openUrl } from '@tauri-apps/plugin-opener';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import type { MergeRequestDetail } from '@/lib/ipc';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const copy = COPY.mr.merge;

type Blockers = keyof typeof copy.blockers;

function describeStatus(status: string): string {
  return status in copy.blockers ? copy.blockers[status as Blockers] : status.replaceAll('_', ' ');
}

type Props = {
  detail: MergeRequestDetail;
  merging: boolean;
  rebasing: boolean;
  onMerge: (options: {
    squash: boolean;
    removeSourceBranch: boolean;
    whenPipelineSucceeds: boolean;
  }) => void;
  onRebase: () => void;
};

function Option({
  checked,
  onChange,
  label
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <label className='flex items-center gap-2 text-[13px] text-foreground-muted'>
      <input
        type='checkbox'
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className='size-3.5 accent-[#6ea8f7]'
      />
      {label}
    </label>
  );
}

/** Whether the merge would work, why not, and the merge button. */
export function MergeBox({ detail, merging, rebasing, onMerge, onRebase }: Props) {
  const [squash, setSquash] = useState(detail.squash);
  const [removeBranch, setRemoveBranch] = useState(detail.removeSourceBranch);
  const [confirming, setConfirming] = useState(false);
  const { row } = detail;
  const open = detail.state === 'opened';
  const mergeable = detail.mergeStatus === 'mergeable';
  const pipelineRunning =
    detail.pipelineStatus === 'running' || detail.pipelineStatus === 'pending';
  // A running pipeline blocks a plain merge, but GitLab can merge when it finishes.
  const canAuto = open && !mergeable && pipelineRunning && !row.hasConflicts;
  const canMerge = open && (mergeable || canAuto) && !merging;

  if (!open) {
    return (
      <div className='flex flex-col gap-1.5'>
        <h3 className='text-xs font-medium text-foreground-subtle'>{copy.title}</h3>
        <p className='text-[13px] text-foreground-muted'>
          {detail.state === 'merged' ? copy.merged : copy.closed}
        </p>
      </div>
    );
  }

  const blockers: string[] = [];
  if (row.hasConflicts) blockers.push(copy.conflicts);
  else if (!mergeable) blockers.push(describeStatus(detail.mergeStatus));
  if (!detail.blockingDiscussionsResolved && !row.hasConflicts) {
    blockers.push(copy.blockers.discussions_not_resolved);
  }

  const start = () => {
    onMerge({ squash, removeSourceBranch: removeBranch, whenPipelineSucceeds: canAuto });
    setConfirming(false);
  };

  return (
    <div className='flex flex-col gap-2.5'>
      <h3 className='text-xs font-medium text-foreground-subtle'>{copy.title}</h3>
      <div
        className={cn(
          'rounded-lg px-3 py-2 text-[13px] leading-5',
          mergeable ? 'bg-positive/10 text-positive' : 'bg-warning/10 text-warning',
          row.hasConflicts && 'bg-negative/10 text-negative'
        )}
      >
        {mergeable
          ? copy.ready
          : [...new Set(blockers)].map((blocker) => <p key={blocker}>{blocker}</p>)}
        {detail.mergeError && <p className='mt-1'>{detail.mergeError}</p>}
      </div>
      {row.hasConflicts && (
        <div className='flex flex-col gap-2'>
          <p className='text-xs leading-4 text-foreground-subtle'>{copy.conflictHint}</p>
          <div className='flex gap-2'>
            <Button variant='secondary' size='sm' disabled={rebasing} onClick={onRebase}>
              {rebasing ? copy.rebasing : copy.rebase}
            </Button>
            <Button
              variant='secondary'
              size='sm'
              onClick={() => void openUrl(`${row.webUrl}/conflicts`)}
            >
              {copy.resolve}
            </Button>
          </div>
        </div>
      )}
      <Option checked={squash} onChange={setSquash} label={copy.squash} />
      <Option checked={removeBranch} onChange={setRemoveBranch} label={copy.removeBranch} />
      {canAuto && <p className='text-xs text-foreground-subtle'>{copy.whenPipeline}</p>}
      <Button disabled={!canMerge} onClick={() => setConfirming(true)}>
        {merging ? copy.merging : canAuto ? copy.buttonAuto : copy.button}
      </Button>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{copy.confirmTitle}</DialogTitle>
            <DialogDescription>
              {copy.confirmBody(row.sourceBranch, row.targetBranch)}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setConfirming(false)}>
              {COPY.mr.cancel}
            </Button>
            <Button onClick={start}>{copy.confirm}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
