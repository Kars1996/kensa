import { useEffect, useRef, useState } from 'react';

import { useHotkeys } from 'react-hotkeys-hook';

import { Skeleton } from '@/components/ui/skeleton';
import type { Issue, IssuePerson } from '@/lib/bindings.gen';
import { type SelectMode } from '@/lib/issues-model';
import { issueKey } from '@/lib/keys';
import { useShortcuts } from '@/lib/shortcuts';

import { COPY } from '@/constants';

import { BOARD_ORDER, type BoardColumn } from '../-lib/issues-board';
import { Column } from './board-column';
import { COLUMN_WIDTH } from './board-layout';
import { HiddenColumns } from './hidden-columns';
import type { PickerKind } from './issue-picker';
import { useStatusDrag } from './status-drag';

type BoardProps = {
  /** The columns that are on the board. Hidden ones are in the panel. */
  columns: BoardColumn[];
  hiddenColumns: BoardColumn[];
  panelOpen: boolean;
  focusedKey: string | null;
  selected: Set<string>;
  editingKey: string | null;
  me: IssuePerson | null;
  showClosed: boolean;
  onHide: (column: BoardColumn) => void;
  onShow: (column: BoardColumn) => void;
  onTogglePanel: () => void;
  onCreateIn: (column: BoardColumn) => void;
  onOpen: (issue: Issue) => void;
  onSelect: (issue: Issue, mode: SelectMode) => void;
  onFocus: (issue: Issue) => void;
  onPick: (issue: Issue, kind: PickerKind, anchor: HTMLElement) => void;
  onRename: (issue: Issue, title: string | null) => void;
  renderMenu: (issue: Issue, children: React.ReactNode) => React.ReactNode;
};

/** The board: one column for each status that has cards, side by side, with the rest at the edge. */
export function IssueBoard({
  columns,
  hiddenColumns,
  panelOpen,
  showClosed,
  onHide,
  onShow,
  onTogglePanel,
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
    <div className='flex min-h-0 flex-1 gap-3 pb-2'>
      <div
        ref={scroller}
        role='group'
        aria-label={COPY.issues.board.label}
        className='flex min-h-0 min-w-0 flex-1 gap-3 overflow-x-auto overflow-y-hidden'
      >
        {columns.map((column) => (
          <Column
            key={column.id}
            column={column}
            hideClosedNote={!showClosed && BOARD_ORDER.indexOf(column.category) >= 3}
            onHide={() => onHide(column)}
            onCreate={() => onCreateIn(column)}
            {...rest}
          />
        ))}
      </div>
      <HiddenColumns
        columns={hiddenColumns}
        open={panelOpen}
        onToggle={onTogglePanel}
        onShow={onShow}
      />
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
