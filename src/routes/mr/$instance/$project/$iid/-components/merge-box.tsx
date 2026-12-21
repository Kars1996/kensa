import { useMemo, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FaCheck, FaRegClock } from 'react-icons/fa';

import { Card } from '@/components/global/card';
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
import { Textarea } from '@/components/ui/textarea';
import { useSetting } from '@/hooks/use-setting';
import { hostWords } from '@/lib/host-words';
import { useHost, type MergeStrategy } from '@/lib/hosts';
import type { MergeRequestDetail, RebaseMode } from '@/lib/ipc';
import { mergeRequestCommitsQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { buildSquashMessage, joinMessage, type SquashMessage } from '../-lib/squash-message';
import { ResolveConflictsButton } from './conflict-banner';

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
    rebase: RebaseMode | null;
    removeSourceBranch: boolean;
    whenPipelineSucceeds: boolean;
    commitMessage: string | null;
  }) => void;
  onRebase: () => void;
};

/** What the merge box sends for a strategy: the squash mark and the way to rebase, if any. */
export function strategyOptions(strategy: MergeStrategy): {
  squash: boolean;
  rebase: RebaseMode | null;
} {
  switch (strategy) {
    case 'squash':
      return { squash: true, rebase: null };
    case 'rebase':
      return { squash: false, rebase: 'fastForward' };
    case 'rebaseMerge':
      return { squash: false, rebase: 'merge' };
    default:
      return { squash: false, rebase: null };
  }
}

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
    <label className='flex cursor-pointer items-center gap-2.5 text-[13.5px]'>
      <input
        type='checkbox'
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className='peer sr-only'
      />
      <span className='grid size-4 place-items-center rounded-[5px] bg-surface-2 text-background ring-1 ring-line-strong peer-checked:bg-foreground peer-checked:shadow-none peer-focus-visible:ring-2 peer-focus-visible:ring-ring'>
        {checked && <FaCheck size={9} />}
      </span>
      {label}
    </label>
  );
}

/** Whether the merge would work, why not, and the merge button. */
export function MergeBox({ detail, merging, rebasing, onMerge, onRebase }: Props) {
  const host = useHost(detail.row.instanceId);
  const [squash, setSquash] = useState(detail.squash);
  const [strategy, setStrategy] = useState<MergeStrategy>(detail.squash ? 'squash' : 'merge');
  // A host that lists a rebase strategy gets a list to pick from, and the others keep the box.
  const picksStrategy = host.mergeStrategies.some((item) => item.startsWith('rebase'));
  const [removeBranch, setRemoveBranch] = useState(detail.removeSourceBranch);
  const [confirming, setConfirming] = useState(false);
  const [bodyFrom] = useSetting('mergeMessageBody');
  const [edited, setEdited] = useState<SquashMessage | null>(null);
  const { row } = detail;
  const { data: commits } = useQuery(
    mergeRequestCommitsQuery(row.instanceId, row.projectId, row.iid)
  );
  // The default follows the setting until the user types. Then the typed text stays.
  const suggested = useMemo(
    () =>
      buildSquashMessage({
        title: row.title,
        iid: row.iid,
        kind: host.kind,
        description: detail.description,
        commits: (commits ?? []).map((commit) => commit.title),
        body: bodyFrom
      }),
    [row.title, row.iid, host.kind, detail.description, commits, bodyFrom]
  );
  const message = edited ?? suggested;
  const squashing = picksStrategy ? strategy === 'squash' : squash;
  const open = detail.state === 'opened';
  const mergeable = detail.mergeStatus === 'mergeable';
  const pipelineRunning =
    detail.pipelineStatus === 'running' || detail.pipelineStatus === 'pending';
  // A running pipeline blocks a plain merge, but GitLab can merge when it finishes.
  const canAuto = open && !mergeable && pipelineRunning && !row.hasConflicts;
  const canMerge = open && (mergeable || canAuto) && !merging;

  if (!open) {
    return (
      <p className='flex items-center gap-2 text-[13px] text-foreground-muted'>
        <span
          className={cn(
            'size-2 rounded-full',
            detail.state === 'merged' ? 'bg-merged' : 'bg-negative'
          )}
        />
        {hostWords(detail.state === 'merged' ? copy.merged : copy.closed, host)}
      </p>
    );
  }

  const blockers: string[] = [];
  if (row.hasConflicts) blockers.push(hostWords(copy.conflicts, host));
  else if (!mergeable) blockers.push(hostWords(describeStatus(detail.mergeStatus), host));
  if (!detail.blockingDiscussionsResolved && !row.hasConflicts) {
    blockers.push(copy.blockers.discussions_not_resolved);
  }

  const start = () => {
    const how = picksStrategy ? strategyOptions(strategy) : { squash, rebase: null };
    onMerge({
      ...how,
      removeSourceBranch: removeBranch,
      whenPipelineSucceeds: canAuto,
      commitMessage: how.squash ? joinMessage(message) : null
    });
    setConfirming(false);
  };

  return (
    <Card title={copy.title} bodyClassName='flex flex-col gap-3 p-4'>
      <div
        className={cn(
          'flex gap-2.5 rounded-[10px] p-3 text-[13.5px] leading-5',
          mergeable ? 'bg-positive/8' : row.hasConflicts ? 'bg-negative/8' : 'bg-warning/8'
        )}
      >
        <span
          className={cn(
            'mt-0.5 grid',
            mergeable ? 'text-positive' : row.hasConflicts ? 'text-negative' : 'text-warning'
          )}
        >
          {mergeable ? <FaCheck size={13} /> : <FaRegClock size={13} />}
        </span>
        <div>
          <div className='font-medium'>{mergeable ? copy.ready : copy.notReady}</div>
          {!mergeable && (
            <div className='text-foreground-muted'>{[...new Set(blockers)].join(' · ')}</div>
          )}
          {detail.mergeError && <div className='mt-1 text-negative'>{detail.mergeError}</div>}
        </div>
      </div>
      {row.hasConflicts && (
        <div className='flex flex-col gap-2'>
          <p className='field-hint'>
            {hostWords(picksStrategy ? copy.openToResolve : copy.conflictHint, host)}
          </p>
          <div className='flex flex-wrap gap-2'>
            <ResolveConflictsButton row={row} />
            {!picksStrategy && (
              <Button variant='secondary' size='sm' disabled={rebasing} onClick={onRebase}>
                {rebasing ? copy.rebasing : copy.rebase}
              </Button>
            )}
            <Button
              variant='secondary'
              size='sm'
              onClick={() => void openUrl(picksStrategy ? row.webUrl : `${row.webUrl}/conflicts`)}
            >
              {hostWords(picksStrategy ? copy.openWeb : copy.resolve, host)}
            </Button>
          </div>
        </div>
      )}
      {picksStrategy ? (
        <label className='flex flex-col gap-1.5 text-[13px] text-foreground-muted'>
          {copy.strategy}
          <select
            value={strategy}
            onChange={(event) => setStrategy(event.target.value as MergeStrategy)}
            className='h-8 rounded-lg bg-surface-2 px-2 text-[13.5px] text-foreground ring-1 ring-line-strong outline-none focus-visible:ring-2 focus-visible:ring-ring'
          >
            {host.mergeStrategies.map((item) => (
              <option key={item} value={item} className='bg-card'>
                {copy.strategies[item]}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <Option checked={squash} onChange={setSquash} label={copy.squash} />
      )}
      {squashing && (
        <div className='flex flex-col gap-1.5'>
          <Input
            aria-label={copy.messageSubject}
            value={message.subject}
            onChange={(event) => setEdited({ ...message, subject: event.target.value })}
            className='h-8 text-[13.5px]'
          />
          <Textarea
            aria-label={copy.messageBody}
            value={message.body}
            rows={4}
            onChange={(event) => setEdited({ ...message, body: event.target.value })}
            className='max-h-60 min-h-20 text-[13px] leading-5'
          />
          {edited && (
            <button
              type='button'
              onClick={() => setEdited(null)}
              className='self-start text-xs text-foreground-subtle hover:text-foreground'
            >
              {copy.messageReset}
            </button>
          )}
        </div>
      )}
      <Option checked={removeBranch} onChange={setRemoveBranch} label={copy.removeBranch} />
      <Button variant='secondary' disabled={!canMerge} onClick={() => setConfirming(true)}>
        {merging ? copy.merging : canAuto ? copy.buttonAuto : copy.button}
      </Button>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{copy.confirmTitle}</DialogTitle>
            <DialogDescription>
              {hostWords(copy.confirmBody(row.sourceBranch, row.targetBranch), host)}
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
      {canAuto && (
        <p className='text-xs text-foreground-muted'>{hostWords(copy.whenPipeline, host)}</p>
      )}
    </Card>
  );
}
