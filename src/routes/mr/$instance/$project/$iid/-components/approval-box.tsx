import { Avatar } from '@/components/global/avatar';
import { Button } from '@/components/ui/button';
import type { ApprovalState } from '@/lib/ipc';

import { COPY } from '@/constants';

type Props = {
  instanceId: number;
  approvals: ApprovalState | null;
  open: boolean;
  pending: boolean;
  onApprove: (approve: boolean) => void;
};

const copy = COPY.mr.approvals;

/** Who approved, how many are still needed, and the button to approve or take it back. */
export function ApprovalBox({ instanceId, approvals, open, pending, onApprove }: Props) {
  return (
    <div className='flex flex-col gap-2'>
      <h3 className='text-xs font-medium text-foreground-subtle'>{copy.title}</h3>
      {approvals === null ? (
        <p className='text-[13px] text-foreground-subtle'>{copy.none}</p>
      ) : (
        <>
          <p className='text-[13px]'>
            <span className={approvals.approved ? 'text-positive' : undefined}>
              {approvals.approved
                ? copy.approved
                : copy.progress(
                    approvals.approvalsRequired - approvals.approvalsLeft,
                    approvals.approvalsRequired
                  )}
            </span>
          </p>
          {approvals.approvedBy.length > 0 && (
            <ul className='flex flex-col gap-1'>
              {approvals.approvedBy.map((person) => (
                <li key={person.username} className='flex items-center gap-2 text-[13px]'>
                  <Avatar
                    name={person.name}
                    instanceId={instanceId}
                    src={person.avatarUrl}
                    size={20}
                  />
                  <span className='truncate'>{person.name}</span>
                </li>
              ))}
            </ul>
          )}
          {open &&
            (approvals.userHasApproved ? (
              <Button
                variant='secondary'
                size='sm'
                disabled={pending}
                onClick={() => onApprove(false)}
              >
                {copy.unapprove}
              </Button>
            ) : approvals.userCanApprove ? (
              <Button size='sm' disabled={pending} onClick={() => onApprove(true)}>
                {copy.approve}
              </Button>
            ) : (
              <p className='text-xs text-foreground-subtle'>{copy.cannot}</p>
            ))}
        </>
      )}
    </div>
  );
}
