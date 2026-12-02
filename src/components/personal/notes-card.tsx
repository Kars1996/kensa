import { useMemo, useState } from 'react';

import { FaLock, FaPlus } from 'react-icons/fa';

import { Card } from '@/components/global/card';
import { useSetting } from '@/hooks/use-setting';
import type { PersonalItem } from '@/lib/bindings.gen';
import { scopeId, sortItems, type ScopeKind, type ScopeRef } from '@/lib/personal-model';
import { usePersonalItems } from '@/lib/personal-queries';
import { cn } from '@/lib/utils';

import { PERSONAL_COPY } from '@/constants';

import { NoteBlock } from './note-block';
import { TodoAdder } from './todo-adder';
import { TodoSections, type CardFilter } from './todo-sections';
import { useAddItem, type AddContext } from './use-add-item';

const copy = PERSONAL_COPY.card;

const FILTERS: CardFilter[] = ['all', 'open', 'done'];

/**
 * "Your notes": a todo checklist and free notes for a place, with the todos and notes of the
 * places that relate to it (the request of a branch, the issue of a request). It is private to
 * this computer, and the card says so.
 */
export function PersonalNotesCard({
  context,
  className,
  compact
}: {
  context: AddContext;
  className?: string;
  /** For a narrow sidebar: no filter tabs, and rows keep the place and date under the text. */
  compact?: boolean;
}) {
  const { data: items = [], isPending } = usePersonalItems(context.refs);
  const [filter, setFilter] = useState<CardFilter>('all');
  const [sort] = useSetting('personalSort');
  const { add } = useAddItem(context);
  const [fresh, setFresh] = useState<number | null>(null);

  const todos = useMemo(() => items.filter((item) => item.kind === 'todo'), [items]);
  // The notes of the place being viewed come first, then those of related places.
  const notes = useMemo(() => {
    const rank = new Map(context.refs.map((ref, index) => [scopeId(ref), index]));
    const at = (item: PersonalItem) =>
      rank.get(scopeId({ kind: item.scopeKind as ScopeKind, key: item.scopeKey })) ?? 99;
    return sortItems(
      items.filter((item) => item.kind === 'note'),
      sort
    ).sort((a, b) => at(a) - at(b));
  }, [items, sort, context.refs]);
  const open = todos.filter((item) => !item.done).length;
  const hereId = context.refs[0] ? scopeId(context.refs[0]) : '';

  const addNote = async () => {
    const created = await add('note', '');
    setFresh(created.id);
  };

  return (
    <Card
      title={copy.title}
      meta={todos.length > 0 ? copy.openCount(open) : undefined}
      className={className}
      bodyClassName='flex flex-col gap-3 p-3'
      action={
        <div className='flex items-center gap-1'>
          {todos.length > 0 && !compact && (
            <div role='group' className='mr-1 flex gap-0.5'>
              {FILTERS.map((value) => (
                <button
                  key={value}
                  type='button'
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                  className={cn(
                    'h-6 rounded-md px-1.5 text-[11px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                    filter === value
                      ? 'bg-surface-3 text-foreground'
                      : 'text-foreground-subtle hover:bg-surface-2 hover:text-foreground'
                  )}
                >
                  {copy.filter[value]}
                </button>
              ))}
            </div>
          )}
          <span
            data-tip={copy.private}
            className='grid size-6 place-items-center text-foreground-subtle'
          >
            <FaLock size={10} aria-label={copy.private} />
          </span>
        </div>
      }
    >
      <TodoAdder context={context} />
      <TodoSections items={items} refs={context.refs} filter={filter} compact={compact} />
      {!isPending && todos.length === 0 && notes.length === 0 && (
        <p className='px-1 text-xs leading-5 text-foreground-subtle'>{copy.empty}</p>
      )}
      <div className='flex flex-col gap-2'>
        <div className='flex h-6 items-center px-1.5'>
          <h3 className='text-[11px] font-medium text-foreground-subtle'>{copy.notes}</h3>
          <span className='flex-1' />
          <button
            type='button'
            onClick={() => void addNote()}
            className='flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-foreground-muted transition-colors outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60'
          >
            <FaPlus size={9} />
            {copy.addNote}
          </button>
        </div>
        {notes.map((note) => (
          <NoteBlock
            key={note.id}
            item={note}
            showScope={
              scopeId({ kind: note.scopeKind as ScopeRef['kind'], key: note.scopeKey }) !== hereId
            }
            autoFocus={note.id === fresh}
          />
        ))}
      </div>
    </Card>
  );
}
