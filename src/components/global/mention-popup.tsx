import { useEffect, useMemo, useRef, useState } from 'react';

import { useQuery } from '@tanstack/react-query';

import { Avatar } from '@/components/global/avatar';
import type { MentionState } from '@/components/global/mention-extension';
import { Private } from '@/components/global/private';
import { Command, CommandGroup, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { useDebounced } from '@/hooks/use-debounced';
import { commands, describeError } from '@/lib/ipc';
import type { MentionHost, MentionPerson } from '@/lib/mention-model';
import { knownPeople, rememberPeople } from '@/lib/mention-names';

import { COPY } from '@/constants';

type Props = {
  state: MentionState | null;
  host: MentionHost;
  instanceId: number;
  projectPath: string;
  onPick: (person: MentionPerson) => void;
  /** Hands the editor a function for its keys: it returns true when the popup used the key. */
  onKeys: (handler: (event: KeyboardEvent) => boolean) => void;
};

/**
 * The list under an `@`. People already seen come first and show at once, then the host's own
 * search adds the rest. The editor keeps focus, so the arrow keys, Enter and Tab come through
 * `keys` and the list only draws which row is current.
 */
export function MentionPopup({ state, host, instanceId, projectPath, onPick, onKeys }: Props) {
  const query = state?.query ?? '';
  const search = useDebounced(query);
  const { data: found = [], error } = useQuery({
    queryKey: ['mention-people', instanceId, projectPath, search],
    queryFn: async () => {
      const people = await commands.searchMentionPeople(instanceId, projectPath, search);
      rememberPeople(host, people);
      return people;
    },
    enabled: state !== null,
    staleTime: 60_000,
    retry: false
  });
  const people = useMemo(() => {
    const seen = new Set<string>();
    return [...knownPeople(host, query), ...found].filter((person) => {
      const key = person.id.toLowerCase();
      return !seen.has(key) && seen.add(key);
    });
  }, [host, query, found]);

  // The first row is current again whenever the typed word changes.
  const [at, setAt] = useState({ query, index: 0 });
  const index = at.query === query ? at.index : 0;
  const setIndex = (next: number | ((value: number) => number)) =>
    setAt((old) => {
      const from = old.query === query ? old.index : 0;
      return { query, index: typeof next === 'function' ? next(from) : next };
    });
  const current = people[Math.min(index, people.length - 1)];

  const live = useRef({ people, current, onPick, open: false });
  useEffect(() => {
    live.current = { people, current, onPick, open: state !== null && people.length > 0 };
  });
  useEffect(() => {
    onKeys((event) => {
      const { people: list, current: row, open } = live.current;
      if (!open) return false;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setIndex((value) => (Math.min(value, list.length - 1) + step + list.length) % list.length);
        return true;
      }
      if ((event.key === 'Enter' || event.key === 'Tab') && row && !event.isComposing) {
        event.preventDefault();
        live.current.onPick(row);
        return true;
      }
      return false;
    });
    // `setIndex` closes over the typed word, so the handler is made again with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  if (!state) return null;
  return (
    <Popover open={people.length > 0 || Boolean(error)} onOpenChange={() => {}}>
      <PopoverContent
        anchor={{ getBoundingClientRect: state.rect }}
        align='start'
        side='bottom'
        initialFocus={false}
        finalFocus={false}
        className='w-72 gap-0 p-0'
      >
        <Command shouldFilter={false} value={current?.id ?? ''} onValueChange={() => {}}>
          <CommandList>
            {error && people.length === 0 && (
              <p className='p-3 text-[13px] text-foreground-muted'>{describeError(error)}</p>
            )}
            <CommandGroup heading={COPY.editor.mentionHeading}>
              {people.map((person, row) => (
                <CommandItem
                  key={person.id}
                  value={person.id}
                  // The editor must not lose focus when a row is pressed.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setIndex(row)}
                  onSelect={() => onPick(person)}
                  className='gap-2'
                >
                  <Avatar name={person.name} instanceId={instanceId} size={20} />
                  <span className='min-w-0 flex-1 truncate'>
                    <Private kind='name'>{person.name}</Private>
                    <span className='ml-1.5 text-xs text-foreground-subtle'>
                      <Private kind='name'>{person.username}</Private>
                    </span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
