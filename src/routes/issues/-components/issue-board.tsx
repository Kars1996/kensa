import { useEffect, useRef, useState, type MouseEvent } from 'react';

import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import { motion, useReducedMotion } from 'motion/react';
import { useHotkeys } from 'react-hotkeys-hook';
import { FaCheck, FaChevronDown, FaChevronRight, FaPlus, FaRegComment } from 'react-icons/fa';

import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import type { Issue, IssuePerson } from '@/lib/bindings.gen';
import { BOARD_ORDER, type BoardColumn } from '@/lib/issues-board';
import { isMe, issueKey } from '@/lib/issues-model';
import { useShortcuts } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { LabelPill, PersonAvatar } from './issue-chips';
import { PriorityIcon, StatusIcon } from './issue-icons';
import type { PickerKind } from './issue-picker';
import { rowId } from './issue-row';
import { useIssueDrag, useStatusDrag, useStatusDrop } from './status-drag';

/** A first guess for the height of a card. The real height is measured once it is on screen. */
const CARD_ESTIMATE = 92;
const CARD_GAP = 8;
export const COLUMN_WIDTH = 288;

/** The part of a card that is only looks, so the card in the page and the one in hand match. */
function CardFace({
  issue,
  selected,
  selecting,
  mine,
  editing,
  onSelect,
  onPick,
  onRename
}: {
  issue: Issue;
  selected: boolean;
  selecting: boolean;
  mine: boolean;
  editing: boolean;
  onSelect?: (range: boolean) => void;
  onPick?: (kind: PickerKind, anchor: HTMLElement) => void;
  onRename?: (title: string | null) => void;
}) {
  const [draft, setDraft] = useState(issue.title);
  const shownLabels = issue.labels.slice(0, 2);
  const hiddenLabels = issue.labels.length - shownLabels.length;
  const stop = (event: MouseEvent) => event.stopPropagation();
  const pick = (kind: PickerKind) => (event: MouseEvent<HTMLElement>) => {
    stop(event);
    onPick?.(kind, event.currentTarget);
  };
  const finish = () => {
    const next = draft.trim();
    onRename?.(next && next !== issue.title ? next : null);
  };
  return (
    <>
      <div className='flex items-center gap-2'>
        <span className='grid size-5 place-items-center' onClick={stop}>
          <span className={cn('group-hover/card:hidden', (selecting || selected) && 'hidden')}>
            <button
              type='button'
              tabIndex={-1}
              aria-label={COPY.issues.pickers.priority}
              onClick={pick('priority')}
              className='grid size-5 place-items-center rounded-md hover:bg-white/8'
            >
              <PriorityIcon priority={issue.priority} />
            </button>
          </span>
          <span className={cn('hidden group-hover/card:block', (selecting || selected) && 'block')}>
            <button
              type='button'
              role='checkbox'
              aria-checked={selected}
              aria-label={selected ? COPY.issues.row.unselect : COPY.issues.row.select}
              tabIndex={-1}
              onClick={(event) => {
                stop(event);
                onSelect?.(event.shiftKey);
              }}
              className={cn(
                'grid size-4 place-items-center rounded-[5px] text-[#141413] transition-colors',
                'shadow-[inset_0_0_0_1px_rgba(255,255,255,.2)] hover:shadow-[inset_0_0_0_1px_rgba(255,255,255,.4)]',
                selected && 'bg-foreground shadow-none'
              )}
            >
              {selected && <FaCheck size={9} />}
            </button>
          </span>
        </span>
        <span className='font-mono text-[11.5px] text-foreground-subtle'>{issue.key}</span>
        <span className='flex-1' />
        {issue.estimate !== null && (
          <span className='text-[11.5px] text-foreground-subtle tabular-nums'>
            {issue.estimate}
          </span>
        )}
        <button
          type='button'
          tabIndex={-1}
          aria-label={`${COPY.issues.pickers.assignee}: ${issue.assignee?.name ?? COPY.issues.filters.unassigned}`}
          onClick={pick('assignee')}
          className={cn(
            'grid size-[22px] place-items-center rounded-full hover:ring-2 hover:ring-white/10',
            mine && 'ring-2 ring-info/70'
          )}
        >
          <PersonAvatar person={issue.assignee} instanceId={issue.instanceId} size={20} />
        </button>
      </div>
      {editing ? (
        <Input
          autoFocus
          value={draft}
          onClick={stop}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === 'Escape') onRename?.(null);
            if (event.key === 'Enter') finish();
          }}
          onBlur={finish}
          className='mt-1.5 h-7 text-[13px]'
        />
      ) : (
        <p className='mt-1.5 line-clamp-2 text-[13px] leading-[18px] break-words'>{issue.title}</p>
      )}
      <div className='mt-2 flex min-h-5 items-center gap-1.5'>
        <button
          type='button'
          tabIndex={-1}
          data-tip={issue.state}
          aria-label={`${COPY.issues.pickers.status}: ${issue.state}`}
          onClick={pick('status')}
          className='grid size-5 shrink-0 place-items-center rounded-md hover:bg-white/8'
        >
          <StatusIcon category={issue.category} />
        </button>
        {shownLabels.map((label) => (
          <LabelPill key={label.name} label={label} className='min-w-0 truncate' />
        ))}
        {hiddenLabels > 0 && (
          <span className='text-[11.5px] text-foreground-subtle'>
            {COPY.issues.moreLabels(hiddenLabels)}
          </span>
        )}
        <span className='flex-1' />
        {issue.commentCount > 0 && (
          <span
            data-tip={COPY.issues.row.comments(issue.commentCount)}
            aria-label={COPY.issues.row.comments(issue.commentCount)}
            className='inline-flex shrink-0 items-center gap-1 text-[11.5px] text-foreground-subtle tabular-nums'
          >
            <FaRegComment size={10} />
            {issue.commentCount}
          </span>
        )}
      </div>
    </>
  );
}

const CARD_CLASS =
  'rounded-[10px] bg-card p-2.5 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_7%,transparent)]';

type CardProps = {
  issue: Issue;
  focused: boolean;
  selected: boolean;
  selecting: boolean;
  editing: boolean;
  mine: boolean;
  onOpen: () => void;
  onSelect: (range: boolean) => void;
  onFocus: () => void;
  onPick: (kind: PickerKind, anchor: HTMLElement) => void;
  onRename: (title: string | null) => void;
};

/** One issue on the board. The whole card is the handle: pull it to another column to move it. */
function BoardCard({ issue, focused, onOpen, onFocus, ...face }: CardProps) {
  const { setNode, handle, dragged } = useIssueDrag(issue, face.editing);
  return (
    <div
      ref={setNode}
      {...handle}
      id={rowId(issue)}
      role='option'
      aria-selected={face.selected}
      aria-label={`${issue.key} ${issue.title}`}
      data-focused={focused || undefined}
      onClick={onOpen}
      onMouseMove={onFocus}
      className={cn(
        CARD_CLASS,
        'group/card relative cursor-grab touch-none transition-[background-color,opacity,box-shadow] select-none hover:bg-[#222220] data-focused:bg-[#222220] data-focused:shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-info)_55%,transparent)]',
        face.selected && 'bg-info/[0.09] hover:bg-info/[0.12]',
        dragged && 'opacity-35'
      )}
    >
      <CardFace issue={issue} {...face} />
    </div>
  );
}

/** The card that follows the pointer. More than one issue shows as a stack with a count. */
export function BoardOverlay({ moving }: { moving: Issue[] }) {
  const reduce = useReducedMotion();
  const first = moving[0];
  if (!first) return null;
  return (
    <div
      style={{ width: COLUMN_WIDTH - 24 }}
      className={cn('relative cursor-grabbing', !reduce && 'rotate-[1.5deg]')}
    >
      {moving.length > 1 && (
        <>
          <span
            className={cn(
              CARD_CLASS,
              'absolute inset-0 translate-x-1.5 translate-y-1.5 opacity-60'
            )}
          />
          <span className='absolute -top-2 -right-2 z-10 grid min-w-5 place-items-center rounded-full bg-info px-1.5 text-[11px] font-semibold text-[#0c0c0b]'>
            {moving.length}
          </span>
        </>
      )}
      <div className={cn(CARD_CLASS, 'relative shadow-2xl ring-1 ring-white/15')}>
        <CardFace issue={first} selected={false} selecting={false} mine={false} editing={false} />
      </div>
    </div>
  );
}

type ColumnProps = {
  column: BoardColumn;
  folded: boolean;
  focusedKey: string | null;
  selected: Set<string>;
  editingKey: string | null;
  me: IssuePerson | null;
  hideClosedNote: boolean;
  onToggleFold: () => void;
  onCreate: () => void;
  onOpen: (issue: Issue) => void;
  onSelect: (issue: Issue, range: boolean) => void;
  onFocus: (issue: Issue) => void;
  onPick: (issue: Issue, kind: PickerKind, anchor: HTMLElement) => void;
  onRename: (issue: Issue, title: string | null) => void;
  renderMenu: (issue: Issue, children: React.ReactNode) => React.ReactNode;
};

/** The look of a drop zone, from how it takes what is in hand. */
function useZoneLook(column: BoardColumn) {
  const [setNode, drop] = useStatusDrop(column);
  const reduce = useReducedMotion();
  const look = {
    ...drop,
    reduce,
    className: cn(
      'transition-[opacity,box-shadow,background-color] duration-150',
      drop.holding && drop.state === 'ok' && 'bg-white/[0.03]',
      drop.over &&
        'bg-info/[0.08] shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--color-info)_60%,transparent)]',
      drop.holding && drop.state === 'blocked' && 'opacity-45',
      (drop.refusing || drop.shaking) &&
        'cursor-not-allowed bg-negative/[0.07] shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--color-negative)_55%,transparent)]'
    )
  };
  return [setNode, look] as const;
}

/** A column with its header and its cards. Only the cards in view are in the page. */
function Column({
  column,
  folded,
  focusedKey,
  selected,
  editingKey,
  me,
  hideClosedNote,
  onToggleFold,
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

  if (folded) {
    return (
      <motion.section
        ref={setZone}
        animate={shake}
        transition={{ duration: 0.4 }}
        data-column={column.id}
        aria-label={COPY.issues.board.column(name, items.length)}
        className={cn(
          'flex h-full w-11 shrink-0 flex-col items-center rounded-xl bg-white/[0.025] py-2',
          look.className
        )}
      >
        <button
          type='button'
          aria-expanded={false}
          aria-label={COPY.issues.board.unfold(name)}
          data-tip={COPY.issues.board.unfold(name)}
          onClick={onToggleFold}
          className='flex flex-1 flex-col items-center gap-3 rounded-lg px-2 py-1 outline-none hover:bg-white/5 focus-visible:bg-white/5'
        >
          <FaChevronRight size={9} className='text-foreground-subtle' />
          <StatusIcon category={column.category} />
          <span className='text-xs text-foreground-subtle tabular-nums'>{items.length}</span>
          <span className='text-[13px] font-medium [writing-mode:vertical-rl]'>{name}</span>
        </button>
      </motion.section>
    );
  }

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
        <button
          type='button'
          aria-expanded
          aria-label={COPY.issues.board.fold(name)}
          data-tip={COPY.issues.board.fold(name)}
          onClick={onToggleFold}
          className='flex min-w-0 flex-1 items-center gap-2 rounded-md text-left outline-none focus-visible:text-foreground'
        >
          <FaChevronDown size={9} className='shrink-0 text-foreground-subtle' />
          <StatusIcon category={column.category} />
          <span className='truncate text-[13px] font-medium'>{name}</span>
          <span className='text-xs text-foreground-subtle tabular-nums'>{items.length}</span>
        </button>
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
                      onSelect={(range) => onSelect(issue, range)}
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

type BoardProps = {
  columns: BoardColumn[];
  /** Whether a column is folded. The page decides, as it also steers the keys with it. */
  isFolded: (column: BoardColumn) => boolean;
  focusedKey: string | null;
  selected: Set<string>;
  editingKey: string | null;
  me: IssuePerson | null;
  showClosed: boolean;
  onToggleFold: (column: BoardColumn) => void;
  onCreateIn: (column: BoardColumn) => void;
  onOpen: (issue: Issue) => void;
  onSelect: (issue: Issue, range: boolean) => void;
  onFocus: (issue: Issue) => void;
  onPick: (issue: Issue, kind: PickerKind, anchor: HTMLElement) => void;
  onRename: (issue: Issue, title: string | null) => void;
  renderMenu: (issue: Issue, children: React.ReactNode) => React.ReactNode;
};

/** The board: one column for each status, side by side, each with its own scroll. */
export function IssueBoard({
  columns,
  isFolded,
  showClosed,
  onToggleFold,
  onCreateIn,
  ...rest
}: BoardProps) {
  const { focusedKey } = rest;
  const scroller = useRef<HTMLDivElement>(null);
  // Bring the column of the focused card into view as the keys move across columns.
  useEffect(() => {
    if (focusedKey === null || !scroller.current) return;
    const column = columns.find((item) =>
      item.issues.some((issue) => issueKey(issue) === focusedKey)
    );
    const node = column
      ? scroller.current.querySelector<HTMLElement>(`[data-column="${CSS.escape(column.id)}"]`)
      : null;
    node?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [focusedKey, columns]);
  return (
    <div
      ref={scroller}
      role='group'
      aria-label={COPY.issues.board.label}
      className='flex min-h-0 flex-1 gap-3 overflow-x-auto overflow-y-hidden pb-2'
    >
      {columns.map((column) => (
        <Column
          key={column.id}
          column={column}
          folded={isFolded(column)}
          hideClosedNote={!showClosed && BOARD_ORDER.indexOf(column.category) >= 3}
          onToggleFold={() => onToggleFold(column)}
          onCreate={() => onCreateIn(column)}
          {...rest}
        />
      ))}
    </div>
  );
}

/**
 * The keys that move a card, or the selection, one column to the side. It is the keyboard way to
 * drag: the same move as a drop, and a line for screen readers says how it went.
 */
export function BoardMoveKeys({
  enabled,
  columns,
  focused,
  selected,
  resolve
}: {
  enabled: boolean;
  columns: BoardColumn[];
  focused: Issue | null;
  selected: Set<string>;
  resolve: (keys: string[]) => Issue[];
}) {
  const { keys } = useShortcuts();
  const { moveTo } = useStatusDrag();
  const [said, setSaid] = useState('');
  const step = (direction: -1 | 1) => {
    if (!focused) return;
    const key = issueKey(focused);
    const from = columns.findIndex((column) =>
      column.issues.some((issue) => issueKey(issue) === key)
    );
    const target = columns[from + direction];
    if (from < 0 || !target) return;
    const issues = selected.has(key) && selected.size > 1 ? resolve([...selected]) : [focused];
    void moveTo(issues, target).then((moved) =>
      setSaid(
        moved
          ? COPY.issues.board.moved(focused.title, target.name)
          : COPY.issues.board.blocked(target.name)
      )
    );
  };
  const options = { enabled, preventDefault: true };
  useHotkeys(keys('issueMoveLeft'), () => step(-1), options);
  useHotkeys(keys('issueMoveRight'), () => step(1), options);
  return (
    <p role='status' aria-live='polite' className='sr-only'>
      {said}
    </p>
  );
}

/** Grey columns with grey cards, the same width as real ones, so nothing jumps when data arrives. */
export function BoardSkeleton() {
  return (
    <div
      aria-busy
      aria-label={COPY.issues.states.loading}
      className='flex min-h-0 flex-1 gap-3 overflow-hidden pb-2'
    >
      {BOARD_ORDER.map((category, column) => (
        <div
          key={category}
          style={{ width: COLUMN_WIDTH }}
          className='flex h-full shrink-0 flex-col gap-2 rounded-xl bg-white/[0.025] p-1.5'
        >
          <Skeleton className='m-1 h-3 w-24 bg-white/6' />
          {Array.from({ length: 4 - (column % 3) }, (_, card) => (
            <Skeleton
              key={card}
              style={{ height: 78 + ((card * 13) % 18) }}
              className='rounded-[10px] bg-white/6'
            />
          ))}
        </div>
      ))}
    </div>
  );
}
