import {
  FaCheck,
  FaMinus,
  FaRedo,
  FaRegClock,
  FaRegUser,
  FaShieldAlt,
  FaTimes
} from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { Card } from '@/components/global/card';
import { Private } from '@/components/global/private';
import { Button } from '@/components/ui/button';
import type { ApprovalState, ReviewerVote, VoteKind } from '@/lib/ipc';

import { COPY } from '@/constants';

type Props = {
  instanceId: number;
  approvals: ApprovalState | null;
  /** What each reviewer decided. Empty on hosts that do not keep a vote per person. */
  votes?: ReviewerVote[];
  open: boolean;
  pending: boolean;
  onApprove: (approve: boolean) => void;
  /** Ask one reviewer to look again. Leave it out where the host cannot. */
  onRerequest?: (person: ReviewerVote['person']) => void;
};

const copy = COPY.mr.approvals;

const VOTE_COLOR: Record<VoteKind, string> = {
  approved: 'var(--positive)',
  approvedWithSuggestions: 'var(--positive)',
  none: 'var(--color-foreground-subtle)',
  waiting: 'var(--warning)',
  rejected: 'var(--color-negative)'
};

/** A small glyph for a vote: check, check with a dot, dash, clock or cross. */
function VoteGlyph({ vote }: { vote: VoteKind }) {
  const style = { color: VOTE_COLOR[vote] };
  return (
    <span
      className='relative grid size-[18px] shrink-0 place-items-center'
      style={style}
      role='img'
      aria-label={copy.votes[vote]}
      data-tip={copy.votes[vote]}
    >
      {vote === 'approved' && <FaCheck size={12} />}
      {vote === 'approvedWithSuggestions' && (
        <>
          <FaCheck size={12} />
          <span className='absolute -right-px -bottom-px size-[6px] rounded-full bg-current' />
        </>
      )}
      {vote === 'none' && <FaMinus size={10} />}
      {vote === 'waiting' && <FaRegClock size={12} />}
      {vote === 'rejected' && <FaTimes size={12} />}
    </span>
  );
}

/** One line per reviewer: who, whether a policy requires them, and what they decided. */
function VoteList({
  instanceId,
  votes,
  onRerequest
}: {
  instanceId: number;
  votes: ReviewerVote[];
  onRerequest?: Props['onRerequest'];
}) {
  return (
    <ul className='flex flex-col gap-1 pt-2.5 pb-1'>
      {votes.map((entry) => (
        <li key={entry.person.username} className='group/vote flex items-center gap-2 text-[13px]'>
          <Avatar
            name={entry.person.name}
            instanceId={instanceId}
            src={entry.person.avatarUrl}
            size={20}
          />
          <span className='min-w-0 truncate'>
            <Private kind='name'>{entry.person.name}</Private>
          </span>
          {entry.required && (
            <span className='rounded bg-surface-3 px-1.5 py-px text-[10.5px] text-foreground-muted'>
              {copy.required}
            </span>
          )}
          <span className='flex-1' />
          {onRerequest && entry.vote !== 'none' && (
            <button
              type='button'
              aria-label={copy.rerequest}
              data-tip={copy.rerequest}
              onClick={() => onRerequest(entry.person)}
              className='hidden size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground group-hover/vote:grid'
            >
              <FaRedo size={9} />
            </button>
          )}
          <VoteGlyph vote={entry.vote} />
        </li>
      ))}
    </ul>
  );
}

/** Each approval rule with who can meet it, then who approved, and the button to approve or take it back. */
export function ApprovalBox({
  instanceId,
  approvals,
  votes = [],
  open,
  pending,
  onApprove,
  onRerequest
}: Props) {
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
          {votes.length > 0 && (
            <VoteList instanceId={instanceId} votes={votes} onRerequest={onRerequest} />
          )}
          {approvals.rules.length === 0 &&
            votes.length === 0 &&
            approvals.approvedBy.length > 0 && (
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
                <p className='text-xs text-foreground-subtle'>{copy.cannot}</p>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
