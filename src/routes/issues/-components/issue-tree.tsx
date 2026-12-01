import { useCallback, useEffect, useMemo, useRef } from 'react';

import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';

import type { Issue, IssuePerson } from '@/lib/bindings.gen';
import { isMe, issueKey, type SelectMode } from '@/lib/issues-model';
import type { TreeRow } from '@/lib/issues-tree';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { listMemory } from './issue-list';
import type { PickerKind } from './issue-picker';
import { IssueRow, ROW_HEIGHT } from './issue-row';
import { useIssueDrag, useParentDrop, useStatusDrag } from './status-drag';

const HEADER_HEIGHT = 36;
const GROUP_GAP = 10;

type Props = {
  rows: TreeRow[];
  scroller: HTMLDivElement | null;
  focusedKey: string | null;
  selected: Set<string>;
  editingKey: string | null;
  me: IssuePerson | null;
  progress: Map<string, { done: number; total: number }>;
  onToggle: (issue: Issue) => void;
  onOpen: (issue: Issue) => void;
  onSelect: (issue: Issue, mode: SelectMode) => void;
  onFocus: (issue: Issue) => void;
  onPick: (issue: Issue, kind: PickerKind, anchor: HTMLElement) => void;
  onRename: (issue: Issue, title: string | null) => void;
  renderMenu: (issue: Issue, children: React.ReactNode) => React.ReactNode;
};

/** A row that can be dragged, and that takes another row dropped on it as a child. */
function TreeDragRow({
  issue,
  disabled,
  children
}: {
  issue: Issue;
  disabled: boolean;
  children: React.ReactNode;
}) {
  const { setNode, handle, dragged } = useIssueDrag(issue, disabled);
  const [setZone, drop] = useParentDrop(issue);
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      setNode(node);
      setZone(node);
    },
    [setNode, setZone]
  );
  return (
    <div
      ref={ref}
      {...handle}
      data-tip={drop.over ? COPY.issues.tree.dropOn(issue.key) : undefined}
      className={cn(
        'rounded-lg touch-none select-none',
        dragged && 'opacity-35',
        drop.holding && 'transition-shadow',
        drop.over &&
          'bg-info/[0.12] shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--color-info)_60%,transparent)]'
      )}
    >
      {children}
    </div>
  );
}

/**
 * The parent tree: rows nested under their parents, with a chevron to open or close a branch and
 * a guide line for each level. It is virtualised like the list, so a long tree stays light.
 */
export function IssueTree({
  rows,
  scroller,
  focusedKey,
  selected,
  editingKey,
  me,
  progress,
  onToggle,
  onOpen,
  onSelect,
  onFocus,
  onPick,
  onRename,
  renderMenu
}: Props) {
  const { movingKeys } = useStatusDrag();
  const heldKeys = movingKeys;
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller,
    estimateSize: (index) => {
      const row = rows[index];
      return row.type === 'group' ? HEADER_HEIGHT + GROUP_GAP : ROW_HEIGHT;
    },
    overscan: 14,
    rangeExtractor: (range: Range) => {
      const wanted = new Set(defaultRangeExtractor(range));
      rows.forEach((row, index) => {
        if (row.type === 'issue' && heldKeys.has(issueKey(row.issue))) wanted.add(index);
      });
      return [...wanted].sort((a, b) => a - b);
    },
    initialOffset: listMemory.scrollTop,
    getItemKey: (index) => {
      const row = rows[index];
      return row.type === 'group' ? `group:${row.id}` : issueKey(row.issue);
    }
  });

  const focusIndex = useMemo(
    () =>
      focusedKey === null
        ? -1
        : rows.findIndex((row) => row.type === 'issue' && issueKey(row.issue) === focusedKey),
    [rows, focusedKey]
  );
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
      aria-label={COPY.issues.tree.tree}
      style={{ height: virtualizer.getTotalSize() }}
      className='relative w-full shrink-0'
    >
      {virtualizer.getVirtualItems().map((virtual) => {
        const row = rows[virtual.index];
        return (
          <div
            key={virtual.key}
            data-index={virtual.index}
            className={cn('absolute top-0 left-0 w-full', row.type === 'group' && 'flex items-end')}
            style={{ height: virtual.size, transform: `translateY(${virtual.start}px)` }}
          >
            {row.type === 'group' ? (
              <div className='flex h-9 w-full items-center gap-2.5 rounded-lg bg-white/[0.025] pl-3 text-[13px]'>
                <span className='font-medium'>{COPY.issues.tree.unparented}</span>
                <span className='text-xs text-foreground-subtle tabular-nums'>{row.count}</span>
              </div>
            ) : (
              renderMenu(
                row.issue,
                <TreeDragRow issue={row.issue} disabled={editingKey === issueKey(row.issue)}>
                  <IssueRow
                    issue={row.issue}
                    focused={focusedKey === issueKey(row.issue)}
                    selected={selected.has(issueKey(row.issue))}
                    selecting={selecting}
                    editing={editingKey === issueKey(row.issue)}
                    mine={isMe(row.issue.assignee, me)}
                    progress={progress.get(issueKey(row.issue))}
                    tree={{
                      depth: row.depth,
                      expandable: row.expandable,
                      expanded: row.expanded,
                      context: row.context,
                      onToggle: () => onToggle(row.issue)
                    }}
                    onOpen={() => onOpen(row.issue)}
                    onSelect={(mode) => onSelect(row.issue, mode)}
                    onFocus={() => onFocus(row.issue)}
                    onPick={(kind, anchor) => onPick(row.issue, kind, anchor)}
                    onRename={(title) => onRename(row.issue, title)}
                  />
                </TreeDragRow>
              )
            )}
          </div>
        );
      })}
    </div>
  );
}
