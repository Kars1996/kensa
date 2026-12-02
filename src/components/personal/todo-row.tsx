import { useRef, useState } from 'react';

import { Reorder, useDragControls } from 'motion/react';
import { FaCheck, FaGripVertical, FaRegBookmark, FaBookmark, FaRegTrashAlt } from 'react-icons/fa';

import { Private, usePrivate } from '@/components/global/private';
import { useSetting } from '@/hooks/use-setting';
import type { PersonalItem } from '@/lib/bindings.gen';
import type { Scope, ScopeKind } from '@/lib/personal-model';
import { cn } from '@/lib/utils';

import { PERSONAL_COPY } from '@/constants';

import { DueButton, ScopeChip } from './chips';

const copy = PERSONAL_COPY.card;

type Props = {
  item: PersonalItem;
  /** Show where the item lives. Items of the place being viewed leave it out. */
  showScope: boolean;
  /** Drag handle and Alt with the arrows. Off when the list is sorted by time. */
  sortable: boolean;
  compact?: boolean;
  onToggle: (done: boolean) => void;
  onEdit: (body: string) => void;
  onDue: (due: string) => void;
  onPin: (pinned: boolean) => void;
  onDelete: () => void;
  /** Alt+Up (-1) or Alt+Down (1) moves the item by one place. */
  onMove: (direction: -1 | 1) => void;
  onDragEnd: () => void;
};

/** One todo: a tick, its text, a due date, and the actions that show on hover or focus. */
export function TodoRow({
  item,
  showScope,
  sortable,
  compact,
  onToggle,
  onEdit,
  onDue,
  onPin,
  onDelete,
  onMove,
  onDragEnd
}: Props) {
  const controls = useDragControls();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
  const [confirmDelete] = useSetting('personalConfirmDelete');
  const covered = usePrivate('body') === 'hide';
  const text = useRef<HTMLButtonElement>(null);

  const startEdit = () => {
    if (covered) return;
    setDraft(item.body);
    setEditing(true);
  };
  const finish = (keep: boolean) => {
    setEditing(false);
    const next = draft.trim();
    if (keep && next && next !== item.body) onEdit(next);
    // The button is back after the edit ends. Put the focus on it, so the keyboard keeps its place.
    requestAnimationFrame(() => text.current?.focus());
  };
  const scope: Scope = { kind: item.scopeKind as ScopeKind, key: item.scopeKey };

  return (
    <Reorder.Item
      as='li'
      value={item.id}
      data-todo-id={item.id}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      layout='position'
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      whileDrag={{ scale: 1.01, boxShadow: '0 8px 24px rgba(0,0,0,.35)', zIndex: 5 }}
      className={cn(
        'group/todo relative flex items-start gap-2 rounded-lg px-1.5 transition-colors hover:bg-surface-1 focus-within:bg-surface-1',
        compact ? 'min-h-7' : 'min-h-8',
        item.pinned && 'bg-surface-1/60'
      )}
    >
      {sortable && (
        <span
          aria-hidden
          data-tip={copy.dragHandle}
          onPointerDown={(event) => controls.start(event)}
          className='absolute top-1/2 -left-3 hidden -translate-y-1/2 cursor-grab touch-none text-foreground-subtle group-hover/todo:block active:cursor-grabbing'
        >
          <FaGripVertical size={9} />
        </span>
      )}
      <button
        type='button'
        role='checkbox'
        aria-checked={item.done}
        aria-label={copy.toggle(item.done)}
        onClick={() => onToggle(!item.done)}
        className={cn(
          'mt-[8px] grid size-4 shrink-0 place-items-center rounded-full outline-none transition-[background-color,box-shadow,transform] duration-200',
          'ring-1 ring-line-strong focus-visible:ring-2 focus-visible:ring-ring active:scale-90',
          item.done ? 'bg-positive text-background ring-0' : 'hover:ring-foreground-muted'
        )}
      >
        <FaCheck
          size={8}
          className={cn(
            'transition-[opacity,transform] duration-200',
            item.done ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
          )}
        />
      </button>
      <div className='min-w-0 flex-1'>
        {editing ? (
          <input
            autoFocus
            value={draft}
            aria-label={copy.editNote}
            onChange={(event) => setDraft(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={() => finish(true)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) finish(true);
              if (event.key === 'Escape') finish(false);
            }}
            className='h-6 w-full rounded-md bg-surface-2 px-1.5 text-[13px] ring-1 ring-ring/60 outline-none'
          />
        ) : (
          <button
            ref={text}
            data-todo-text
            type='button'
            onClick={startEdit}
            onKeyDown={(event) => {
              if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
                if (!sortable) return;
                event.preventDefault();
                event.stopPropagation();
                onMove(event.key === 'ArrowUp' ? -1 : 1);
                // The list re-renders in the new order. The same button keeps the focus.
              }
            }}
            className={cn(
              'block w-full py-1 text-left text-[13px] leading-5 outline-none transition-[color,opacity] duration-300',
              'focus-visible:text-foreground',
              item.done ? 'text-foreground-subtle line-through opacity-70' : 'text-foreground'
            )}
          >
            <span className='[overflow-wrap:anywhere]'>
              <Private kind='body'>{item.body}</Private>
            </span>
          </button>
        )}
        {/* In a narrow place the place and the date go under the text, so the text keeps its width. */}
        {compact && !editing && (showScope || item.due) && (
          <div className='flex flex-wrap items-center gap-1.5 pb-1'>
            {showScope && <ScopeChip scope={scope} label={item.scopeLabel} />}
            {item.due && <DueButton due={item.due} done={item.done} onChange={onDue} />}
          </div>
        )}
      </div>
      {!compact && showScope && !editing && <ScopeChip scope={scope} label={item.scopeLabel} />}
      {(!compact || !item.due) && (
        <DueButton due={item.due} done={item.done} onChange={onDue} className='mt-1' />
      )}
      {asking ? (
        <span className='mt-1 flex shrink-0 items-center gap-1 text-[11px]'>
          <button
            type='button'
            autoFocus
            onClick={onDelete}
            onKeyDown={(event) => event.key === 'Escape' && setAsking(false)}
            className='h-5 rounded-md bg-negative/15 px-1.5 text-negative outline-none hover:bg-negative/25 focus-visible:ring-2 focus-visible:ring-negative/50'
          >
            {copy.confirmYes}
          </button>
          <button
            type='button'
            onClick={() => setAsking(false)}
            className='h-5 rounded-md px-1.5 text-foreground-muted outline-none hover:bg-surface-2'
          >
            {copy.confirmNo}
          </button>
        </span>
      ) : (
        <span className='mt-0.5 flex shrink-0 items-center'>
          <button
            type='button'
            aria-label={item.pinned ? copy.unpin : copy.pin}
            data-tip={item.pinned ? copy.unpin : copy.pin}
            onClick={() => onPin(!item.pinned)}
            className={cn(
              'grid size-6 place-items-center rounded-md outline-none transition-[opacity,colors] hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring/60',
              item.pinned
                ? 'text-warning'
                : 'text-foreground-subtle opacity-0 group-hover/todo:opacity-100 group-focus-within/todo:opacity-100 hover:text-foreground'
            )}
          >
            {item.pinned ? <FaBookmark size={10} /> : <FaRegBookmark size={10} />}
          </button>
          <button
            type='button'
            aria-label={copy.delete}
            data-tip={copy.delete}
            onClick={() => (confirmDelete ? setAsking(true) : onDelete())}
            className='grid size-6 place-items-center rounded-md text-foreground-subtle opacity-0 transition-[opacity,colors] outline-none group-hover/todo:opacity-100 group-focus-within/todo:opacity-100 hover:bg-surface-2 hover:text-negative focus-visible:ring-2 focus-visible:ring-ring/60'
          >
            <FaRegTrashAlt size={10} />
          </button>
        </span>
      )}
    </Reorder.Item>
  );
}
