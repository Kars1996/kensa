import { useState, type MouseEvent } from 'react';

import { useReducedMotion } from 'motion/react';
import { FaCheck, FaRegComment } from 'react-icons/fa';

import { Input } from '@/components/ui/input';
import type { Issue } from '@/lib/bindings.gen';
import { useIssueDisplay } from '@/lib/issues-display';
import { selectModeOf, type SelectMode } from '@/lib/issues-model';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { LabelPill, PersonAvatar } from './issue-chips';
import { PriorityIcon, StatusIcon } from './issue-icons';
import { ParentChip, useParents } from './issue-parents';
import type { PickerKind } from './issue-picker';
import { rowId } from './issue-row';
import { RequestChip } from './request-chip';
import { useIssueDrag } from './status-drag';

import { COLUMN_WIDTH } from './board-layout';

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
  onSelect?: (mode: SelectMode) => void;
  onPick?: (kind: PickerKind, anchor: HTMLElement) => void;
  onRename?: (title: string | null) => void;
}) {
  const [draft, setDraft] = useState(issue.title);
  const { shows } = useIssueDisplay();
  const chain = useParents(issue);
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
            {shows('priority') && (
              <button
                type='button'
                tabIndex={-1}
                aria-label={COPY.issues.pickers.priority}
                onClick={pick('priority')}
                className='grid size-5 place-items-center rounded-md hover:bg-white/8'
              >
                <PriorityIcon priority={issue.priority} />
              </button>
            )}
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
                onSelect?.(selectModeOf(event));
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
        {shows('id') && (
          <span className='font-mono text-[11.5px] text-foreground-subtle'>{issue.key}</span>
        )}
        <span className='flex-1' />
        {shows('estimate') && issue.estimate !== null && (
          <span className='text-[11.5px] text-foreground-subtle tabular-nums'>
            {issue.estimate}
          </span>
        )}
        {shows('assignee') && (
          <button
            type='button'
            tabIndex={-1}
            aria-label={`${COPY.issues.pickers.assignee}: ${issue.assignee?.name ?? COPY.issues.filters.unassigned}`}
            onClick={pick('assignee')}
            className={cn(
              'grid size-[22px] place-items-center rounded-full hover:ring-2 hover:ring-white/10',
              mine && 'ring-1 ring-line-strong'
            )}
          >
            <PersonAvatar person={issue.assignee} instanceId={issue.instanceId} size={20} />
          </button>
        )}
      </div>
      {shows('parent') && issue.parentId !== null && (
        <ParentChip
          issue={issue}
          chain={chain}
          className='mt-1.5 flex max-w-full bg-transparent px-0'
        />
      )}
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
      <div
        className={cn(
          'mt-2 flex min-h-5 items-center gap-1.5',
          !shows('status') && !shows('labels') && !shows('comments') && 'hidden'
        )}
      >
        {shows('status') && (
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
        )}
        {shows('labels') &&
          shownLabels.map((label) => (
            <LabelPill key={label.name} label={label} className='min-w-0 truncate' />
          ))}
        {shows('labels') && hiddenLabels > 0 && (
          <span className='text-[11.5px] text-foreground-subtle'>
            {COPY.issues.moreLabels(hiddenLabels)}
          </span>
        )}
        <span className='flex-1' />
        <RequestChip issue={issue} />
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
  onSelect: (mode: SelectMode) => void;
  onFocus: () => void;
  onPick: (kind: PickerKind, anchor: HTMLElement) => void;
  onRename: (title: string | null) => void;
};

/** One issue on the board. The whole card is the handle: pull it to another column to move it. */
export function BoardCard({ issue, focused, onOpen, onFocus, ...face }: CardProps) {
  // Shift extends a range from the last pick, Ctrl or Cmd toggles one card. A plain click opens.
  const click = (event: MouseEvent) => {
    const mode = selectModeOf(event);
    if (mode === 'range' || event.ctrlKey || event.metaKey) face.onSelect(mode);
    else onOpen();
  };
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
      onClick={click}
      onMouseMove={onFocus}
      className={cn(
        CARD_CLASS,
        'group/card relative cursor-grab touch-none transition-[background-color,opacity,box-shadow] select-none hover:bg-[#222220] data-focused:bg-[#222220] data-focused:shadow-[inset_0_0_0_1px_var(--selected-line)]',
        face.selected && 'bg-selected hover:bg-selected',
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
          <span className='absolute -top-2 -right-2 z-10 grid min-w-5 place-items-center rounded-full bg-foreground px-1.5 text-[11px] font-semibold text-background'>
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
