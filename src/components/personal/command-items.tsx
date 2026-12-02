import { useNavigate } from '@tanstack/react-router';
import { FaRegCheckCircle, FaRegStickyNote, FaPlus } from 'react-icons/fa';

import { Private } from '@/components/global/private';
import { CommandGroup, CommandItem, CommandShortcut } from '@/components/ui/command';
import { usePersonalJump } from '@/hooks/use-personal-jump';
import { openQuickAdd } from '@/hooks/use-personal-place';
import { noteTitle } from '@/lib/personal-model';
import { usePersonalSearch } from '@/lib/personal-queries';
import { useShortcuts } from '@/lib/shortcuts';

import { PERSONAL_COPY } from '@/constants';

const copy = PERSONAL_COPY.command;

/**
 * The command menu's part for notes and todos: add a todo or a note to the place you are on, go to
 * your todos, and your todos and notes as search results. `run` closes the menu first.
 */
export function PersonalCommands({
  query,
  run
}: {
  query: string;
  run: (action: () => void) => () => void;
}) {
  const navigate = useNavigate();
  const { label } = useShortcuts();
  const { jump } = usePersonalJump();
  const { data: found = [] } = usePersonalSearch(query);
  return (
    <>
      <CommandGroup heading={copy.group}>
        <CommandItem value={copy.addTodo} onSelect={run(() => openQuickAdd('todo'))}>
          <FaPlus />
          <span>{copy.addTodo}</span>
          <CommandShortcut>{label('personalAddTodo')}</CommandShortcut>
        </CommandItem>
        <CommandItem value={copy.addNote} onSelect={run(() => openQuickAdd('note'))}>
          <FaRegStickyNote />
          <span>{copy.addNote}</span>
        </CommandItem>
        <CommandItem value={copy.goTo} onSelect={run(() => void navigate({ to: '/todos' }))}>
          <FaRegCheckCircle />
          <span>{copy.goTo}</span>
          <CommandShortcut>{label('personalOpenTodos')}</CommandShortcut>
        </CommandItem>
      </CommandGroup>
      {found.length > 0 && (
        <CommandGroup heading={PERSONAL_COPY.card.title}>
          {found.map((item) => (
            <CommandItem
              key={item.id}
              value={`${item.kind === 'todo' ? copy.result : copy.noteResult} ${item.body} ${item.scopeLabel} ${item.id}`}
              onSelect={run(() => jump(item))}
            >
              {item.kind === 'todo' ? <FaRegCheckCircle /> : <FaRegStickyNote />}
              <span className='min-w-0 flex-1 truncate'>
                <Private kind='body'>
                  {item.kind === 'todo' ? item.body : noteTitle(item.body) || copy.noteResult}
                </Private>
              </span>
              {item.scopeLabel && (
                <span className='shrink-0 text-xs text-foreground-subtle'>
                  <Private kind='title'>{item.scopeLabel.split(' ')[0]}</Private>
                </span>
              )}
            </CommandItem>
          ))}
        </CommandGroup>
      )}
    </>
  );
}
