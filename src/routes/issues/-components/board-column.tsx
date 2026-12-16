import { useEffect, useRef, useState } from 'react';

import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import { motion, useReducedMotion } from 'motion/react';
import { FaEllipsisH, FaPlus } from 'react-icons/fa';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import type { Issue, IssuePerson } from '@/lib/bindings.gen';
import { isMe, type SelectMode } from '@/lib/issues-model';
import { issueKey } from '@/lib/keys';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { type BoardColumn } from '../-lib/issues-board';
import { BoardCard } from './board-card';
import { CARD_ESTIMATE, CARD_GAP, COLUMN_WIDTH } from './board-layout';
import { StatusIcon } from './issue-icons';
import type { PickerKind } from './issue-picker';
import { useStatusDrag, useStatusDrop } from './status-drag';

type ColumnProps = {
  column: BoardColumn;
  focusedKey: string | null;
  selected: Set<string>;
  editingKey: string | null;
  me: IssuePerson | null;
  hideClosedNote: boolean;
  onHide: () => void;
  onCreate: () => void;
  onOpen: (issue: Issue) => void;
  onSelect: (issue: Issue, mode: SelectMode) => void;
  onFocus: (issue: Issue) => void;
  onPick: (issue: Issue, kind: PickerKind, anchor: HTMLElement) => void;
  onRename: (issue: Issue, title: string | null) => void;
  renderMenu: (issue: Issue, children: React.ReactNode) => React.ReactNode;
};

/** The look of a drop zone, from how it takes what is in hand. */
export function useZoneLook(column: BoardColumn) {
  const [setNode, drop] = useStatusDrop(column);
  const reduce = useReducedMotion();
  const look = {
    ...drop,
    reduce,
    className: cn(
      'transition-[opacity,box-shadow,background-color] duration-150',
      drop.holding && drop.state === 'ok' && 'bg-white/[0.03]',
      drop.over && 'bg-selected shadow-[inset_0_0_0_1.5px_var(--selected-line)]',
      drop.holding && drop.state === 'blocked' && 'opacity-45',
      (drop.refusing || drop.shaking) &&
        'cursor-not-allowed bg-negative/[0.07] shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--color-negative)_55%,transparent)]'
    )
  };
  return [setNode, look] as const;
}

/** A column with its header and its cards. Only the cards in view are in the page. */
export function Column({
  column,
  focusedKey,
  selected,
  editingKey,
  me,
  hideClosedNote,
  onHide,
  onCreate,
  onOpen,
  onSelect,
  onFocus,
  onPick,
  onRename,
  renderMenu
}: ColumnProps) {
  const [setZone, look] = useZoneLook(column);
  const { movingKeys } = useStatusDrag();
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const items = column.issues;
  // The card in hand stays in the page when it is scrolled far away, or the drag would lose it.
  const heldIndex = items.findIndex((issue) => movingKeys.has(issueKey(issue)));
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller,
    estimateSize: () => CARD_ESTIMATE,
    gap: CARD_GAP,
    overscan: 6,
    getItemKey: (index) => issueKey(items[index]),
    rangeExtractor: (range: Range) => {
      const base = defaultRangeExtractor(range);
      if (heldIndex < 0 || base.includes(heldIndex)) return base;
      return [...base, heldIndex].sort((a, b) => a - b);
    }
  });
  const focusIndex =
    focusedKey === null ? -1 : items.findIndex((issue) => issueKey(issue) === focusedKey);
  const shownFocus = useRef(focusIndex);
  useEffect(() => {
    if (shownFocus.current === focusIndex) return;
    shownFocus.current = focusIndex;
    if (focusIndex >= 0) virtualizer.scrollToIndex(focusIndex, { align: 'auto' });
  }, [focusIndex, virtualizer]);

  const name = column.name;
  const shake = look.shaking && !look.reduce ? { x: [0, -7, 7, -5, 5, -2, 0] } : { x: 0 };

  return (
    <motion.section
      ref={setZone}
      animate={shake}
      transition={{ duration: 0.4 }}
      data-column={column.id}
      aria-label={COPY.issues.board.column(name, items.length)}
      style={{ width: COLUMN_WIDTH }}
      className={cn(
        'flex h-full min-h-0 shrink-0 flex-col rounded-xl bg-white/[0.025]',
        look.className
      )}
    >
      <header className='group/header flex h-9 shrink-0 items-center gap-2 pr-2 pl-2.5'>
        <span className='flex min-w-0 flex-1 items-center gap-2'>
          <StatusIcon category={column.category} />
          <span className='truncate text-[13px] font-medium'>{name}</span>
          <span className='text-xs text-foreground-subtle tabular-nums'>{items.length}</span>
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={COPY.issues.board.columnMenu(name)}
            className='grid size-6 place-items-center rounded-md text-foreground-subtle opacity-0 transition-[opacity,background-color,color] outline-none group-focus-within/header:opacity-100 group-hover/header:opacity-100 hover:bg-white/8 hover:text-foreground data-popup-open:opacity-100'
          >
            <FaEllipsisH size={11} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end' className='w-44'>
            <DropdownMenuItem onClick={onHide}>{COPY.issues.board.hideColumn}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button
          type='button'
          data-tip={COPY.issues.addIn(name)}
          aria-label={COPY.issues.addIn(name)}
          onClick={onCreate}
          className='grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-white/8 hover:text-foreground'
        >
          <FaPlus size={10} />
        </button>
      </header>
      <div
        ref={setScroller}
        role='listbox'
        aria-multiselectable
        aria-label={name}
        className='min-h-0 flex-1 overflow-y-auto px-1.5 pb-2'
      >
        {items.length === 0 ? (
          <p className='grid h-16 place-items-center rounded-lg border border-dashed border-white/10 px-3 text-center text-xs text-foreground-subtle'>
            {look.holding && look.state === 'ok'
              ? COPY.issues.board.dropHere
              : look.refusing
                ? COPY.issues.board.cannotMove
                : hideClosedNote
                  ? COPY.issues.board.closedHidden
                  : COPY.issues.board.empty}
          </p>
        ) : (
          <div style={{ height: virtualizer.getTotalSize() }} className='relative w-full'>
            {virtualizer.getVirtualItems().map((virtual) => {
              const issue = items[virtual.index];
              const key = issueKey(issue);
              return (
                <div
                  key={virtual.key}
                  data-index={virtual.index}
                  ref={virtualizer.measureElement}
                  className='absolute top-0 left-0 w-full'
                  style={{ transform: `translateY(${virtual.start}px)` }}
                >
                  {renderMenu(
                    issue,
                    <BoardCard
                      issue={issue}
                      focused={focusedKey === key}
                      selected={selected.has(key)}
                      selecting={selected.size > 0}
                      editing={editingKey === key}
                      mine={isMe(issue.assignee, me)}
                      onOpen={() => onOpen(issue)}
                      onSelect={(mode) => onSelect(issue, mode)}
                      onFocus={() => onFocus(issue)}
                      onPick={(kind, anchor) => onPick(issue, kind, anchor)}
                      onRename={(title) => onRename(issue, title)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </motion.section>
  );
}
