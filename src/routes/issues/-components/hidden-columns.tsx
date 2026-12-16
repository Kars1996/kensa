import { motion } from 'motion/react';
import { FaChevronDown } from 'react-icons/fa';

import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { type BoardColumn } from '../-lib/issues-board';
import { useZoneLook } from './board-column';
import { StatusIcon } from './issue-icons';
import { useStatusDrag } from './status-drag';

/** One row of the Hidden columns panel. It shows its column on click and takes a card dropped on it. */
function HiddenRow({ column, onShow }: { column: BoardColumn; onShow: () => void }) {
  const [setZone, look] = useZoneLook(column);
  const shake = look.shaking && !look.reduce ? { x: [0, -5, 5, -3, 3, 0] } : { x: 0 };
  return (
    <motion.li
      ref={setZone}
      animate={shake}
      transition={{ duration: 0.4 }}
      data-column={column.id}
      className={cn('rounded-lg', look.className)}
    >
      <button
        type='button'
        aria-label={COPY.issues.board.showColumn(column.name)}
        data-tip={COPY.issues.board.showColumn(column.name)}
        onClick={onShow}
        className='flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] outline-none hover:bg-white/5 focus-visible:bg-white/5'
      >
        <StatusIcon category={column.category} />
        <span className='min-w-0 flex-1 truncate'>{column.name}</span>
        <span className='text-xs text-foreground-subtle tabular-nums'>{column.issues.length}</span>
      </button>
    </motion.li>
  );
}

/**
 * The columns that are not on the board, as in Linear: an empty column leaves the board and waits
 * here. A card dropped on a row moves to that status, which is also how a card gets into an empty one.
 */
export function HiddenColumns({
  columns,
  open,
  onToggle,
  onShow
}: {
  columns: BoardColumn[];
  open: boolean;
  onToggle: () => void;
  onShow: (column: BoardColumn) => void;
}) {
  const { moving } = useStatusDrag();
  // While a card is in hand the rows must be in sight, as they are drop targets.
  const shown = open || moving.length > 0;
  if (columns.length === 0) return null;
  return (
    <aside
      aria-label={COPY.issues.board.hiddenColumns}
      className='flex h-full w-56 shrink-0 flex-col rounded-xl bg-white/[0.025] p-1.5'
    >
      <button
        type='button'
        aria-expanded={shown}
        onClick={onToggle}
        className='flex h-8 items-center gap-2 rounded-lg px-2 text-left text-[13px] font-medium outline-none hover:bg-white/5 focus-visible:bg-white/5'
      >
        <FaChevronDown
          size={9}
          className={cn(
            'shrink-0 text-foreground-subtle transition-transform duration-200 motion-reduce:transition-none',
            !shown && '-rotate-90'
          )}
        />
        <span className='flex-1'>{COPY.issues.board.hiddenColumns}</span>
        <span className='text-xs font-normal text-foreground-subtle tabular-nums'>
          {columns.length}
        </span>
      </button>
      {shown && (
        <ul className='mt-1 flex min-h-0 flex-col gap-0.5 overflow-y-auto'>
          {columns.map((column) => (
            <HiddenRow key={column.id} column={column} onShow={() => onShow(column)} />
          ))}
        </ul>
      )}
    </aside>
  );
}
