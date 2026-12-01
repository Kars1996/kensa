import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';

import { useVirtualizer } from '@tanstack/react-virtual';
import { FaChevronRight, FaPlus } from 'react-icons/fa';

import { Skeleton } from '@/components/ui/skeleton';
import type { Issue, StatusCategory } from '@/lib/bindings.gen';
import { issueKey, type IssueGroup } from '@/lib/issues-model';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { StatusIcon } from './issue-icons';
import type { PickerKind } from './issue-picker';
import { IssueRow, ROW_GRID, ROW_HEIGHT } from './issue-row';

const HEADER_HEIGHT = 36;
// A group after the first leaves a gap above its header, so groups read as separate blocks.
const GROUP_GAP = 10;

type Item =
  | { type: 'group'; category: StatusCategory; count: number; first: boolean }
  | { type: 'issue'; issue: Issue };

/** The rows that are on screen in order, with a header before each group and none for a collapsed one. */
export function flatten(groups: IssueGroup[], collapsed: string[]): Item[] {
  return groups.flatMap((group, index): Item[] => [
    { type: 'group', category: group.category, count: group.issues.length, first: index === 0 },
    ...(collapsed.includes(group.category)
      ? []
      : group.issues.map((issue): Item => ({ type: 'issue', issue })))
  ]);
}

const sizeOf = (item: Item) =>
  item.type === 'issue' ? ROW_HEIGHT : HEADER_HEIGHT + (item.first ? 0 : GROUP_GAP);

/** Where the list was left. It lives outside the page so coming back from an issue finds it again. */
export const listMemory: { scrollTop: number; focusedKey: string | null; selected: string[] } = {
  scrollTop: 0,
  focusedKey: null,
  selected: []
};

type Props = {
  items: Item[];
  /** The element that scrolls. It is state in the page, as a ref is not there yet on the first render. */
  scroller: HTMLDivElement | null;
  focusedKey: string | null;
  selected: Set<string>;
  editingKey: string | null;
  onToggleGroup: (category: StatusCategory) => void;
  onCreateIn: (category: StatusCategory) => void;
  onOpen: (issue: Issue) => void;
  onSelect: (issue: Issue, range: boolean) => void;
  onFocus: (issue: Issue) => void;
  onPick: (issue: Issue, kind: PickerKind, anchor: HTMLElement) => void;
  onRename: (issue: Issue, title: string | null) => void;
  renderMenu: (issue: Issue, children: React.ReactNode) => React.ReactNode;
  collapsed: string[];
};

/** The grouped, virtualised list. Only the rows in view are in the page, however many there are. */
export function IssueList({
  items,
  scroller,
  focusedKey,
  selected,
  editingKey,
  onToggleGroup,
  onCreateIn,
  onOpen,
  onSelect,
  onFocus,
  onPick,
  onRename,
  renderMenu,
  collapsed
}: Props) {
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller,
    estimateSize: (index) => sizeOf(items[index]),
    overscan: 14,
    initialOffset: listMemory.scrollTop,
    getItemKey: (index) => {
      const item = items[index];
      return item.type === 'group' ? `group:${item.category}` : issueKey(item.issue);
    }
  });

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
      className='relative w-full'
    >
      {virtualizer.getVirtualItems().map((virtual) => {
        const item = items[virtual.index];
        return (
          <div
            key={virtual.key}
            data-index={virtual.index}
            className={cn(
              'absolute top-0 left-0 w-full',
              item.type === 'group' && 'flex items-end'
            )}
            style={{ height: virtual.size, transform: `translateY(${virtual.start}px)` }}
          >
            {item.type === 'group' ? (
              <GroupHeader
                category={item.category}
                count={item.count}
                open={!collapsed.includes(item.category)}
                onToggle={() => onToggleGroup(item.category)}
                onCreate={() => onCreateIn(item.category)}
              />
            ) : (
              renderMenu(
                item.issue,
                <IssueRow
                  issue={item.issue}
                  focused={focusedKey === issueKey(item.issue)}
                  selected={selected.has(issueKey(item.issue))}
                  selecting={selecting}
                  editing={editingKey === issueKey(item.issue)}
                  onOpen={() => onOpen(item.issue)}
                  onSelect={(range) => onSelect(item.issue, range)}
                  onFocus={() => onFocus(item.issue)}
                  onPick={(kind, anchor) => onPick(item.issue, kind, anchor)}
                  onRename={(title) => onRename(item.issue, title)}
                />
              )
            )}
          </div>
        );
      })}
    </div>
  );
}

function GroupHeader({
  category,
  count,
  open,
  onToggle,
  onCreate
}: {
  category: StatusCategory;
  count: number;
  open: boolean;
  onToggle: () => void;
  onCreate: () => void;
}) {
  const name = COPY.issues.groups[category];
  return (
    <div className='group/header flex h-9 w-full items-center gap-2 rounded-lg bg-white/[0.025] pr-2 pl-3'>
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
            'shrink-0 text-foreground-subtle transition-transform duration-200',
            open && 'rotate-90'
          )}
        />
        <StatusIcon category={category} />
        <span className='text-[13px] font-medium'>{name}</span>
        <span className='text-xs text-foreground-subtle tabular-nums'>{count}</span>
      </button>
      <button
        type='button'
        data-tip={COPY.issues.addIn(name)}
        aria-label={COPY.issues.addIn(name)}
        onClick={onCreate}
        className='grid size-6 place-items-center rounded-md text-foreground-subtle opacity-0 transition-[opacity,background-color,color] outline-none group-focus-within/header:opacity-100 group-hover/header:opacity-100 hover:bg-white/8 hover:text-foreground'
      >
        <FaPlus size={10} />
      </button>
    </div>
  );
}

/** Rows of grey bars with the same columns and height as real rows, so the list does not jump. */
export function IssueListSkeleton({ rows = 14 }: { rows?: number }) {
  return (
    <div aria-busy aria-label={COPY.issues.states.loading} className='flex flex-col'>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} style={{ height: ROW_HEIGHT }} className={cn(ROW_GRID, 'rounded-lg px-3')}>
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
