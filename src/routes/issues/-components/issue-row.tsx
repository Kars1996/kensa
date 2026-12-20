import { useState, type MouseEvent } from 'react';

import { FaCheck, FaChevronRight, FaGripVertical, FaRegComment } from 'react-icons/fa';

import { Input } from '@/components/ui/input';
import type { Issue } from '@/lib/bindings.gen';
import { listRowHeight } from '@/lib/display';
import { formatWhen } from '@/lib/format';
import { useIssueDisplay } from '@/lib/issues-display';
import { selectModeOf, type SelectMode } from '@/lib/issues-model';
import { issueKey } from '@/lib/keys';
import { toUnixSeconds } from '@/lib/people';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { LabelPill, PersonAvatar } from './issue-chips';
import { PriorityIcon, StatusIcon } from './issue-icons';
import { ParentChip, useParents } from './issue-parents';
import type { PickerKind } from './issue-picker';
import { RequestChip } from './request-chip';

/** The height of one issue row, by the density setting. */
export const rowHeight = () => listRowHeight();

/**
 * The columns every row and the skeleton share, so a column lines up across groups and nothing
 * moves when the data arrives.
 */
export const ROW_GRID =
  'grid grid-cols-[20px_52px_16px_minmax(0,1fr)_96px_28px_22px_30px] items-center gap-x-2.5';

/** The columns of a row in the parent tree: a chevron comes first, and the indent is padding. */
const ROW_GRID_TREE =
  'grid grid-cols-[16px_20px_52px_16px_minmax(0,1fr)_96px_28px_22px_30px] items-center gap-x-2.5';

/** Where a row in the tree sits: how deep, and whether it has a branch to open. */
type TreeInfo = {
  depth: number;
  expandable: boolean;
  expanded: boolean;
  /** A parent fetched for context: it does not match the filters, so it reads dimmer. */
  context: boolean;
  onToggle: () => void;
};

const TREE_INDENT = 18;

export const rowId = (issue: Pick<Issue, 'instanceId' | 'id'>) => `issue-row-${issueKey(issue)}`;

type Props = {
  issue: Issue;
  focused: boolean;
  selected: boolean;
  /** With anything selected, every row shows its tick so the selection is easy to extend. */
  selecting: boolean;
  editing: boolean;
  /** The row is assigned to the signed-in person. */
  mine: boolean;
  /** Sub-issues among the loaded rows, as done over all. `undefined` when there are none. */
  progress?: { done: number; total: number };
  /** Set in the parent tree. The row is then indented and has a chevron. */
  tree?: TreeInfo;
  onOpen: () => void;
  onSelect: (mode: SelectMode) => void;
  onFocus: () => void;
  onPick: (kind: PickerKind, anchor: HTMLElement) => void;
  onRename: (title: string | null) => void;
};

function Tick({
  selected,
  onToggle
}: {
  selected: boolean;
  onToggle: (event: MouseEvent) => void;
}) {
  return (
    <button
      type='button'
      role='checkbox'
      aria-checked={selected}
      aria-label={selected ? COPY.issues.row.unselect : COPY.issues.row.select}
      tabIndex={-1}
      onClick={onToggle}
      className={cn(
        'grid size-4 place-items-center rounded-[5px] text-[#141413] transition-colors',
        'shadow-[inset_0_0_0_1px_rgba(255,255,255,.2)] hover:shadow-[inset_0_0_0_1px_rgba(255,255,255,.4)]',
        selected && 'bg-foreground shadow-none'
      )}
    >
      {selected && <FaCheck size={9} />}
    </button>
  );
}

/** A small pie and the count of finished sub-issues over all of them, as Linear shows it. */
function SubIssueProgress({ done, total }: { done: number; total: number }) {
  const label = COPY.issues.row.subIssues(done, total);
  return (
    <span
      data-tip={label}
      aria-label={label}
      className='inline-flex shrink-0 items-center gap-1 text-[11.5px] text-foreground-subtle tabular-nums'
    >
      <span
        aria-hidden
        className='size-3 rounded-full'
        style={{
          background: `conic-gradient(var(--color-foreground-muted) ${(done / total) * 360}deg, rgba(255,255,255,.14) 0)`
        }}
      />
      {done}/{total}
    </span>
  );
}

/** One issue: priority, number, status, title with its labels, then project, estimate, person, age. */
export function IssueRow({
  issue,
  focused,
  selected,
  selecting,
  editing,
  mine,
  progress,
  tree,
  onOpen,
  onSelect,
  onFocus,
  onPick,
  onRename
}: Props) {
  const [draft, setDraft] = useState(issue.title);
  const { shows } = useIssueDisplay();
  const chain = useParents(issue);
  const shownLabels = issue.labels.slice(0, 2);
  const hiddenLabels = issue.labels.length - shownLabels.length;
  const age = toUnixSeconds(issue.updatedAt);
  const chip = issue.iteration ?? issue.project;
  const stop = (event: MouseEvent) => event.stopPropagation();
  // Shift extends a range from the last pick, Ctrl or Cmd toggles one row. A plain click opens.
  const click = (event: MouseEvent) => {
    const mode = selectModeOf(event);
    if (mode === 'range' || event.ctrlKey || event.metaKey) onSelect(mode);
    else onOpen();
  };
  const finish = () => {
    const next = draft.trim();
    onRename(next && next !== issue.title ? next : null);
  };

  return (
    <div
      id={rowId(issue)}
      role='option'
      aria-selected={selected}
      data-focused={focused || undefined}
      data-tab-path={`/issues/${issue.instanceId}/${issue.id}`}
      data-tab-title={issue.title}
      onClick={click}
      onMouseMove={onFocus}
      className={cn(
        tree ? ROW_GRID_TREE : ROW_GRID,
        'group/row relative h-9 cursor-default rounded-lg pr-3 text-[13.5px] transition-colors',
        tree ? 'pl-3' : 'px-3',
        'hover:bg-white/[0.04] data-focused:bg-white/[0.06]',
        selected && 'bg-selected hover:bg-selected data-focused:bg-selected',
        tree?.context && 'opacity-60'
      )}
      style={{
        height: rowHeight(),
        paddingLeft: tree ? 12 + tree.depth * TREE_INDENT : undefined
      }}
    >
      {tree &&
        Array.from({ length: tree.depth }, (_, level) => (
          <span
            key={level}
            aria-hidden
            className='pointer-events-none absolute inset-y-0 w-px bg-white/8'
            style={{ left: 12 + level * TREE_INDENT + 8 }}
          />
        ))}
      {focused && (
        <span className='pointer-events-none absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-foreground/70' />
      )}
      <FaGripVertical
        size={9}
        aria-hidden
        className='pointer-events-none absolute top-1/2 left-0.5 -translate-y-1/2 text-foreground-subtle opacity-0 transition-opacity group-hover/row:opacity-70 motion-reduce:transition-none'
      />
      {tree && (
        <span className='grid place-items-center' onClick={stop}>
          {tree.expandable && (
            <button
              type='button'
              tabIndex={-1}
              aria-expanded={tree.expanded}
              aria-label={
                tree.expanded
                  ? COPY.issues.tree.collapse(issue.title)
                  : COPY.issues.tree.expand(issue.title)
              }
              onClick={(event) => {
                stop(event);
                tree.onToggle();
              }}
              className='grid size-4 place-items-center rounded text-foreground-subtle hover:bg-white/8 hover:text-foreground'
            >
              <FaChevronRight
                size={8}
                className={cn(
                  'transition-transform duration-150 motion-reduce:transition-none',
                  tree.expanded && 'rotate-90'
                )}
              />
            </button>
          )}
        </span>
      )}
      <span className='grid place-items-center' onClick={stop}>
        <span className={cn('group-hover/row:hidden', (selecting || selected) && 'hidden')}>
          {shows('priority') && (
            <button
              type='button'
              tabIndex={-1}
              aria-label={COPY.issues.pickers.priority}
              onClick={(event) => {
                stop(event);
                onPick('priority', event.currentTarget);
              }}
              className='grid size-5 place-items-center rounded-md hover:bg-white/8'
            >
              <PriorityIcon priority={issue.priority} />
            </button>
          )}
        </span>
        <span className={cn('hidden group-hover/row:block', (selecting || selected) && 'block')}>
          <Tick selected={selected} onToggle={(event) => onSelect(selectModeOf(event))} />
        </span>
      </span>
      <span className='font-mono text-[12px] text-foreground-subtle'>
        {shows('id') ? issue.key : ''}
      </span>
      <button
        type='button'
        tabIndex={-1}
        data-tip={issue.state}
        aria-label={`${COPY.issues.pickers.status}: ${issue.state}`}
        onClick={(event) => {
          stop(event);
          onPick('status', event.currentTarget);
        }}
        className={cn(
          'grid size-5 -translate-x-0.5 place-items-center rounded-md hover:bg-white/8',
          !shows('status') && 'invisible'
        )}
      >
        <StatusIcon category={issue.category} />
      </button>
      <span className='flex min-w-0 items-center gap-2.5'>
        {editing ? (
          <Input
            autoFocus
            value={draft}
            onClick={stop}
            onChange={(event) => setDraft(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape') onRename(null);
              if (event.key === 'Enter') finish();
            }}
            onBlur={finish}
            className='h-7 min-w-0 flex-1 text-[13.5px]'
          />
        ) : (
          <>
            <span className='truncate'>{issue.title}</span>
            {progress && <SubIssueProgress done={progress.done} total={progress.total} />}
            {shows('parent') && !tree && issue.parentId !== null && (
              <ParentChip issue={issue} chain={chain} className='hidden @2xl:inline-flex' />
            )}
            {shows('comments') && issue.commentCount > 0 && (
              <span
                data-tip={COPY.issues.row.comments(issue.commentCount)}
                aria-label={COPY.issues.row.comments(issue.commentCount)}
                className='inline-flex shrink-0 items-center gap-1 text-[11.5px] text-foreground-subtle tabular-nums'
              >
                <FaRegComment size={10} />
                {issue.commentCount}
              </span>
            )}
            <RequestChip issue={issue} />
            <span className='flex shrink-0 items-center gap-1.5'>
              {shows('labels') &&
                shownLabels.map((label) => (
                  <LabelPill key={label.name} label={label} className='hidden @xl:inline-flex' />
                ))}
              {shows('labels') && hiddenLabels > 0 && (
                <span className='hidden text-[11.5px] text-foreground-subtle @xl:inline'>
                  {COPY.issues.moreLabels(hiddenLabels)}
                </span>
              )}
            </span>
          </>
        )}
      </span>
      <span className='truncate text-right text-xs text-foreground-subtle' data-tip={issue.project}>
        {shows('iteration') ? chip : ''}
      </span>
      <span className='text-right text-xs text-foreground-subtle tabular-nums'>
        {shows('estimate') ? (issue.estimate ?? '') : ''}
      </span>
      <button
        type='button'
        tabIndex={-1}
        aria-label={`${COPY.issues.pickers.assignee}: ${issue.assignee?.name ?? COPY.issues.filters.unassigned}`}
        onClick={(event) => {
          stop(event);
          onPick('assignee', event.currentTarget);
        }}
        className={cn(
          'grid size-[22px] place-items-center rounded-full hover:ring-2 hover:ring-white/10',
          !shows('assignee') && 'invisible',
          // The person the list is "mine" for gets a quiet ring, so their work stands out.
          mine && 'ring-1 ring-line-strong'
        )}
      >
        <PersonAvatar person={issue.assignee} instanceId={issue.instanceId} size={20} />
      </button>
      <span className='text-right text-xs text-foreground-subtle tabular-nums'>
        {age === null ? '' : formatWhen(age)}
      </span>
    </div>
  );
}
