import { FaCheck, FaRegUser, FaShieldAlt } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { Card } from '@/components/global/card';
import { Private } from '@/components/global/private';
import { Button } from '@/components/ui/button';
import { hostWords } from '@/lib/host-words';
import { useHost } from '@/lib/hosts';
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

/** Each approval rule with who can meet it, then who approved, and the button to approve or take it back. */
export function ApprovalBox({ instanceId, approvals, open, pending, onApprove }: Props) {
  const host = useHost(instanceId);
  const given = approvals ? approvals.approvalsRequired - approvals.approvalsLeft : 0;
  return (
    <Card
      variant='plain'
      title={copy.title}
      bodyClassName=''
      action={
        approvals && approvals.approvalsRequired > 0 ? (
          <span className='text-xs text-foreground-muted tabular-nums'>
            {copy.ofTotal(Math.max(0, given), approvals.approvalsRequired)}
          </span>
        ) : undefined
      }
    >
      {approvals === null ? (
        <p className='py-3 text-[13px] text-foreground-subtle'>{copy.none}</p>
      ) : (
        <>
          {approvals.rules.map((rule) => {
            const met = rule.approved || rule.approvedBy.length >= rule.approvalsRequired;
            return (
              <div
                key={`${rule.kind}:${rule.name}`}
                className='flex min-h-10 items-center gap-2.5 py-1.5 edge-b'
              >
                <span
                  style={{ color: met ? 'var(--positive)' : 'var(--warning)' }}
                  className='grid'
                >
                  {rule.kind === 'code_owner' ? <FaShieldAlt size={14} /> : <FaRegUser size={13} />}
                </span>
                <div className='min-w-0 flex-1'>
                  <div className='truncate text-[13.5px]'>
                    {rule.kind === 'code_owner' ? copy.codeOwners(rule.name) : rule.name}
                  </div>
                  <div className='truncate text-xs text-foreground-muted'>
                    <Private kind='name'>
                      {rule.approvedBy.length > 0
                        ? rule.approvedBy.map((person) => person.name).join(', ')
                        : rule.eligible.map((person) => person.name).join(', ')}
                    </Private>
                  </div>
                </div>
                <span
                  style={{ color: met ? 'var(--positive)' : 'var(--warning)' }}
                  className='text-xs tabular-nums'
                >
                  {copy.ofTotal(rule.approvedBy.length, rule.approvalsRequired)}
                </span>
              </div>
            );
          })}
          {approvals.rules.length === 0 && (
            <p className='py-3 text-[13px]'>
              <span className={approvals.approved ? 'text-positive' : 'text-foreground-muted'}>
                {approvals.approved
                  ? copy.approved
                  : copy.progress(given, approvals.approvalsRequired)}
              </span>
            </p>
          )}
          {approvals.rules.length === 0 && approvals.approvedBy.length > 0 && (
            <ul className='flex flex-col gap-1 pb-3'>
              {approvals.approvedBy.map((person) => (
                <li key={person.username} className='flex items-center gap-2 text-[13px]'>
                  <Avatar
                    name={person.name}
                    instanceId={instanceId}
                    src={person.avatarUrl}
                    size={20}
                  />
                  <span className='truncate'>
                    <Private kind='name'>{person.name}</Private>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {open && (
            <div className='py-3'>
              {approvals.userHasApproved ? (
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
                  <FaCheck size={10} />
                  {copy.approve}
                </Button>
              ) : (
                <p className='text-xs text-foreground-subtle'>{hostWords(copy.cannot, host)}</p>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
