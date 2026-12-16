import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import { motion, useReducedMotion } from 'motion/react';
import { FaChevronRight, FaPlus } from 'react-icons/fa';

import { Skeleton } from '@/components/ui/skeleton';
import type { Issue, IssuePerson, StatusCategory } from '@/lib/bindings.gen';
import { isMe, type IssueGroup, type SelectMode } from '@/lib/issues-model';
import { issueKey } from '@/lib/keys';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { categoryTarget } from '../-lib/issues-board';
import { StatusIcon } from './issue-icons';
import type { PickerKind } from './issue-picker';
import { IssueRow, ROW_GRID, rowHeight } from './issue-row';
import { useIssueDrag, useStatusDrag, useStatusDrop } from './status-drag';

const HEADER_HEIGHT = 36;
// A group after the first leaves a gap above its header, so groups read as separate blocks.
const GROUP_GAP = 10;
/** How long a group takes to open or close. */
const COLLAPSE_MS = 180;
/**
 * A group with more rows than this opens and closes at once. Moving every row of a long group each
 * frame is where a virtualised list janks, and nobody watches forty rows slide.
 */
const ANIMATED_GROUP_MAX = 40;

type Item =
  | { type: 'group'; category: StatusCategory; count: number; state: string | null; first: boolean }
  | { type: 'issue'; issue: Issue; category: StatusCategory };

/** The rows that are on screen in order, with a header before each group and none for a collapsed one. */
export function flatten(groups: IssueGroup[], collapsed: string[], headers = true): Item[] {
  return groups.flatMap((group, index): Item[] => [
    ...(headers
      ? [
          {
            type: 'group',
            category: group.category,
            count: group.issues.length,
            state: group.state,
            first: index === 0
          } as Item
        ]
      : []),
    ...(collapsed.includes(group.category)
      ? []
      : group.issues.map((issue): Item => ({ type: 'issue', issue, category: group.category })))
  ]);
}

/** A group that is opening or closing, and how much of its rows show, from 0 (none) to 1 (all). */
type Motion = { category: StatusCategory; opening: boolean; shown: number };

const sizeOf = (item: Item, motion: Motion | null) => {
  if (item.type === 'group') return HEADER_HEIGHT + (item.first ? 0 : GROUP_GAP);
  return motion?.category === item.category ? Math.round(rowHeight() * motion.shown) : rowHeight();
};

/**
 * Animate a group opening or closing while the list is virtualised. While it moves, the group's
 * rows stay in the list and their height follows `shown`, so the rows below slide with it. A group
 * with many rows, and anyone who asks for reduced motion, changes at once.
 */
function useGroupMotion(groups: IssueGroup[], collapsed: string[]) {
  const reduce = useReducedMotion();
  const [motion, setMotion] = useState<Motion | null>(null);
  // The setting is parsed again on every render, so the effect watches its content, not the array.
  const collapsedKey = collapsed.join('|');
  const before = useRef(collapsedKey);
  const groupsRef = useRef(groups);
  useEffect(() => {
    groupsRef.current = groups;
  });

  // Before the frame is painted, so the rows of a closing group are never missing for one frame.
  useLayoutEffect(() => {
    const previous = before.current.split('|');
    const current = collapsedKey.split('|');
    before.current = collapsedKey;
    const changed = groupsRef.current.find(
      (group) => previous.includes(group.category) !== current.includes(group.category)
    );
    if (!changed || reduce || changed.issues.length > ANIMATED_GROUP_MAX) return;
    const opening = !current.includes(changed.category);
    const started = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - started) / COLLAPSE_MS);
      // Ease out, so the group settles gently.
      const eased = 1 - (1 - progress) ** 3;
      setMotion({
        category: changed.category,
        opening,
        shown: opening ? eased : 1 - eased
      });
      if (progress < 1) frame = requestAnimationFrame(step);
      else setMotion(null);
    };
    setMotion({ category: changed.category, opening, shown: opening ? 0 : 1 });
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      setMotion(null);
    };
  }, [collapsedKey, reduce]);

  // While it moves, the rows of the group are in the list even when it ends closed.
  const moving = motion?.category;
  const shownCollapsed = useMemo(
    () => (collapsedKey === '' ? [] : collapsedKey.split('|')).filter((item) => item !== moving),
    [collapsedKey, moving]
  );
  return { motion, shownCollapsed };
}

/** Where the list was left. It lives outside the page so coming back from an issue finds it again. */
export const listMemory: { scrollTop: number; focusedKey: string | null; selected: string[] } = {
  scrollTop: 0,
  focusedKey: null,
  selected: []
};

type Props = {
  groups: IssueGroup[];
  collapsed: string[];
  /** No group headers: one plain list of rows. */
  flat?: boolean;
  /** The element that scrolls. It is state in the page, as a ref is not there yet on the first render. */
  scroller: HTMLDivElement | null;
  focusedKey: string | null;
  selected: Set<string>;
  editingKey: string | null;
  me: IssuePerson | null;
  progress: Map<string, { done: number; total: number }>;
  onToggleGroup: (category: StatusCategory) => void;
  onCreateIn: (category: StatusCategory) => void;
  onOpen: (issue: Issue) => void;
  onSelect: (issue: Issue, mode: SelectMode) => void;
  onFocus: (issue: Issue) => void;
  onPick: (issue: Issue, kind: PickerKind, anchor: HTMLElement) => void;
  onRename: (issue: Issue, title: string | null) => void;
  renderMenu: (issue: Issue, children: React.ReactNode) => React.ReactNode;
};

/** The grouped, virtualised list. Only the rows in view are in the page, however many there are. */
export function IssueList({
  groups,
  collapsed,
  flat = false,
  scroller,
  focusedKey,
  selected,
  editingKey,
  me,
  progress,
  onToggleGroup,
  onCreateIn,
  onOpen,
  onSelect,
  onFocus,
  onPick,
  onRename,
  renderMenu
}: Props) {
  const { motion, shownCollapsed } = useGroupMotion(groups, collapsed);
  const items = useMemo(
    () => flatten(groups, shownCollapsed, !flat),
    [groups, shownCollapsed, flat]
  );
  const { movingKeys } = useStatusDrag();
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller,
    estimateSize: (index) => sizeOf(items[index], motion),
    overscan: 14,
    // The headers are the drop zones and the row in hand is the drag. All stay in the page, however
    // far the list has scrolled.
    rangeExtractor: (range: Range) => {
      const wanted = new Set(defaultRangeExtractor(range));
      items.forEach((item, index) => {
        if (item.type === 'group' || movingKeys.has(issueKey(item.issue))) wanted.add(index);
      });
      return [...wanted].sort((a, b) => a - b);
    },
    initialOffset: listMemory.scrollTop,
    getItemKey: (index) => {
      const item = items[index];
      return item.type === 'group' ? `group:${item.category}` : issueKey(item.issue);
    }
  });
  // Row heights are not measured from the page, so a change of the animated size is told to the
  // virtualizer by hand, before the frame is painted.
  const shown = motion?.shown;
  useLayoutEffect(() => {
    virtualizer.measure();
  }, [shown, items, virtualizer]);

  // Put the list back where it was when the page opens, and remember where it is when it closes.
  // The list is only as tall as its rows once they are measured, so the first tries may not reach
  // the old position. A few frames are enough for it to settle.
  useLayoutEffect(() => {
    if (!scroller) return;
    let frame = 0;
    let timer = 0;
    const apply = () => {
      scroller.scrollTop = listMemory.scrollTop;
      if (Math.abs(scroller.scrollTop - listMemory.scrollTop) > 1 && frame++ < 12) {
        timer = requestAnimationFrame(apply);
      }
    };
    apply();
    return () => cancelAnimationFrame(timer);
  }, [scroller]);
  // The position is kept as it changes. A closing page has already lost its element by then.
  useEffect(() => {
    if (!scroller) return;
    const remember = () => {
      listMemory.scrollTop = scroller.scrollTop;
    };
    scroller.addEventListener('scroll', remember, { passive: true });
    return () => scroller.removeEventListener('scroll', remember);
  }, [scroller]);

  const focusIndex = useMemo(
    () =>
      focusedKey === null
        ? -1
        : items.findIndex((item) => item.type === 'issue' && issueKey(item.issue) === focusedKey),
    [items, focusedKey]
  );
  // Keep the focused row in view as keys move it. Opening the page leaves the scroll as it was.
  const shownFocus = useRef(focusIndex);
  useEffect(() => {
    if (shownFocus.current === focusIndex) return;
    shownFocus.current = focusIndex;
    if (focusIndex >= 0) virtualizer.scrollToIndex(focusIndex, { align: 'auto' });
  }, [focusIndex, virtualizer]);

  const selecting = selected.size > 0;
  return (
    <div
      role='listbox'
      aria-multiselectable
      aria-label={COPY.issues.list}
      aria-activedescendant={focusedKey ? `issue-row-${focusedKey}` : undefined}
      style={{ height: virtualizer.getTotalSize() }}
      className='relative w-full shrink-0'
    >
      {virtualizer.getVirtualItems().map((virtual) => {
        const item = items[virtual.index];
        const moving = item.type === 'issue' && motion?.category === item.category;
        return (
          <div
            key={virtual.key}
            data-index={virtual.index}
            className={cn(
              'absolute top-0 left-0 w-full',
              item.type === 'group' && 'flex items-end',
              // A row that is sliding is clipped to its shrinking box and cannot be clicked.
              moving && 'pointer-events-none overflow-hidden'
            )}
            style={{
              height: virtual.size,
              transform: `translateY(${virtual.start}px)`,
              opacity: moving ? motion.shown : undefined
            }}
          >
            {item.type === 'group' ? (
              <GroupHeader
                category={item.category}
                count={item.count}
                state={item.state}
                open={!collapsed.includes(item.category)}
                onToggle={() => onToggleGroup(item.category)}
                onCreate={() => onCreateIn(item.category)}
              />
            ) : (
              renderMenu(
                item.issue,
                <DragRow issue={item.issue} disabled={editingKey === issueKey(item.issue)}>
                  <IssueRow
                    issue={item.issue}
                    focused={focusedKey === issueKey(item.issue)}
                    selected={selected.has(issueKey(item.issue))}
                    selecting={selecting}
                    editing={editingKey === issueKey(item.issue)}
                    mine={isMe(item.issue.assignee, me)}
                    progress={progress.get(issueKey(item.issue))}
                    onOpen={() => onOpen(item.issue)}
                    onSelect={(mode) => onSelect(item.issue, mode)}
                    onFocus={() => onFocus(item.issue)}
                    onPick={(kind, anchor) => onPick(item.issue, kind, anchor)}
                    onRename={(title) => onRename(item.issue, title)}
                  />
                </DragRow>
              )
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A row that can be dragged onto a group header to change its status. */
function DragRow({
  issue,
  disabled,
  children
}: {
  issue: Issue;
  disabled: boolean;
  children: React.ReactNode;
}) {
  const { setNode, handle, dragged } = useIssueDrag(issue, disabled);
  return (
    <div
      ref={setNode}
      {...handle}
      className={cn('touch-none select-none', dragged && 'opacity-35')}
    >
      {children}
    </div>
  );
}

/** The row that follows the pointer. More than one issue shows as the first with a count. */
export function ListOverlay({ moving }: { moving: Issue[] }) {
  const first = moving[0];
  if (!first) return null;
  return (
    <div className='relative flex h-9 w-[min(560px,80vw)] cursor-grabbing items-center gap-3 rounded-lg bg-card pr-3 pl-3 text-[13.5px] shadow-2xl ring-1 ring-white/15'>
      <StatusIcon category={first.category} />
      <span className='font-mono text-[12px] text-foreground-subtle'>{first.key}</span>
      <span className='truncate'>{first.title}</span>
      {moving.length > 1 && (
        <span className='absolute -top-2 -right-2 grid min-w-5 place-items-center rounded-full bg-foreground px-1.5 text-[11px] font-semibold text-background'>
          {moving.length}
        </span>
      )}
    </div>
  );
}

function GroupHeader({
  category,
  count,
  state,
  open,
  onToggle,
  onCreate
}: {
  category: StatusCategory;
  count: number;
  /** The host's own state, when every issue in the group has the same one. */
  state: string | null;
  open: boolean;
  onToggle: () => void;
  onCreate: () => void;
}) {
  const name = COPY.issues.groups[category];
  // "Done · Closed" says more than "Done", but "Todo · Todo" says nothing.
  const exact = state !== null && state.toLowerCase() !== name.toLowerCase() ? state : null;
  const [setZone, drop] = useStatusDrop(categoryTarget(category, COPY.issues.groups));
  const reduce = useReducedMotion();
  return (
    <motion.div
      ref={setZone}
      animate={drop.shaking && !reduce ? { x: [0, -7, 7, -5, 5, -2, 0] } : { x: 0 }}
      transition={{ duration: 0.4 }}
      className={cn(
        'group/header flex h-9 w-full items-center gap-2 rounded-lg bg-white/[0.025] pr-2 pl-3 transition-[opacity,box-shadow,background-color] duration-150',
        drop.holding && drop.state === 'ok' && 'bg-white/[0.06]',
        drop.over && 'bg-selected shadow-[inset_0_0_0_1.5px_var(--selected-line)]',
        drop.holding && drop.state === 'blocked' && 'opacity-45',
        (drop.refusing || drop.shaking) &&
          'cursor-not-allowed bg-negative/[0.08] shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--color-negative)_55%,transparent)]'
      )}
    >
      <button
        type='button'
        aria-expanded={open}
        aria-label={open ? COPY.issues.collapse(name) : COPY.issues.expand(name)}
        onClick={onToggle}
        className='flex min-w-0 flex-1 items-center gap-2.5 text-left outline-none focus-visible:text-foreground'
      >
        <FaChevronRight
          size={9}
          className={cn(
            'shrink-0 text-foreground-subtle transition-transform duration-200 motion-reduce:transition-none',
            open && 'rotate-90'
          )}
        />
        <StatusIcon category={category} />
        <span className='text-[13px] font-medium'>{name}</span>
        {exact && <span className='truncate text-xs text-foreground-subtle'>{exact}</span>}
        <span className='text-xs text-foreground-subtle tabular-nums'>{count}</span>
      </button>
      <button
        type='button'
        data-tip={COPY.issues.addIn(name)}
        aria-label={COPY.issues.addIn(name)}
        onClick={onCreate}
        className='grid size-6 place-items-center rounded-md text-foreground-subtle opacity-0 transition-[opacity,background-color,color] outline-none group-focus-within/header:opacity-100 group-hover/header:opacity-100 hover:bg-white/8 hover:text-foreground motion-reduce:transition-none'
      >
        <FaPlus size={10} />
      </button>
    </motion.div>
  );
}

/** Rows of grey bars with the same columns and height as real rows, so the list does not jump. */
export function IssueListSkeleton({ rows = 14 }: { rows?: number }) {
  return (
    <div aria-busy aria-label={COPY.issues.states.loading} className='flex flex-col'>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          style={{ height: rowHeight() }}
          className={cn(ROW_GRID, 'rounded-lg px-3')}
        >
          <Skeleton className='size-3.5 rounded-sm bg-white/6' />
          <Skeleton className='h-2.5 w-10 bg-white/6' />
          <Skeleton className='size-3.5 rounded-full bg-white/6' />
          <Skeleton
            className='h-2.5 bg-white/6'
            style={{ width: `${38 + ((index * 37) % 42)}%` }}
          />
          <Skeleton className='ml-auto h-2.5 w-14 bg-white/6' />
          <span />
          <Skeleton className='size-5 rounded-full bg-white/6' />
          <Skeleton className='ml-auto h-2.5 w-5 bg-white/6' />
        </div>
      ))}
    </div>
  );
}
