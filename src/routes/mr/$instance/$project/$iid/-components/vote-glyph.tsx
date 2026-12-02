import { FaCheck, FaMinus, FaRegClock, FaTimes } from 'react-icons/fa';

import type { VoteKind } from '@/lib/ipc';

const VOTE_COLOR: Record<VoteKind, string> = {
  approved: 'var(--positive)',
  approvedWithSuggestions: 'var(--positive)',
  none: 'var(--color-foreground-subtle)',
  waiting: 'var(--warning)',
  rejected: 'var(--color-negative)'
};

/** A small glyph for a vote: check, check with a dot, dash, clock or cross. `label` is its tip. */
export function VoteGlyph({ vote, label }: { vote: VoteKind; label: string }) {
  return (
    <span
      className='relative grid size-[18px] shrink-0 place-items-center'
      style={{ color: VOTE_COLOR[vote] }}
      role='img'
      aria-label={label}
      data-tip={label}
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
