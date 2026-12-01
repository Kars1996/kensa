import { useNavigate } from '@tanstack/react-router';
import { FaCodeBranch, FaExclamationTriangle } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import type { MergeRequestRow } from '@/lib/ipc';

import { CONFLICT_COPY } from '@/constants';

/** Opens the Conflicts tab of a request. */
export function ResolveConflictsButton({ row }: { row: MergeRequestRow }) {
  const navigate = useNavigate();
  return (
    <Button
      size='sm'
      onClick={() =>
        void navigate({
          to: '/mr/$instance/$project/$iid/conflicts',
          params: {
            instance: String(row.instanceId),
            project: String(row.projectId),
            iid: String(row.iid)
          }
        })
      }
    >
      <FaCodeBranch />
      {CONFLICT_COPY.banner.action}
    </Button>
  );
}

/** A warning at the top of the overview when the request cannot be merged because of conflicts. */
export function ConflictBanner({ row }: { row: MergeRequestRow }) {
  return (
    <div
      role='status'
      className='flex items-start gap-3 rounded-[12px] bg-warning/8 p-4 ring-1 ring-warning/25'
    >
      <FaExclamationTriangle size={14} className='mt-0.5 shrink-0 text-warning' />
      <div className='flex min-w-0 flex-1 flex-col gap-1 text-[13.5px] leading-5'>
        <span className='font-medium'>{CONFLICT_COPY.banner.title(row.targetBranch)}</span>
        <span className='text-foreground-muted'>{CONFLICT_COPY.banner.body}</span>
      </div>
      <ResolveConflictsButton row={row} />
    </div>
  );
}
