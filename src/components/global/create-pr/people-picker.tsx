import { useState, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaCheck, FaChevronDown } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { useDebounced } from '@/hooks/use-debounced';
import type { RequestPerson } from '@/lib/bindings.gen';
import { describeError } from '@/lib/ipc';
import { initials } from '@/lib/format';
import { prPeopleQuery } from '@/lib/pr-queries';

import { PR_COPY } from '@/constants';

import { PrPillPicker } from './pill-picker';

const copy = PR_COPY.dialog;

/** Two letters in a circle, for a person with no picture. */
function PersonDot({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <span
      style={{ width: size, height: size, fontSize: size * 0.45 }}
      className='grid shrink-0 place-items-center rounded-full bg-surface-3 font-medium text-foreground-muted'
    >
      {initials(name)}
    </span>
  );
}

type PeopleProps = {
  label: string;
  instanceId: number;
  project: string;
  /** GitHub searches the whole host and needs a few letters. */
  needsQuery: boolean;
  selected: RequestPerson[];
  multiple: boolean;
  onChange: (people: RequestPerson[]) => void;
  /** Buttons under the list, such as saving the choice as a default. */
  footer?: (selected: RequestPerson[]) => ReactNode;
  emptyLabel: string;
};

/** Reviewers or an assignee: a pill that shows who is chosen and a list to search. */
export function PeoplePicker({
  label,
  instanceId,
  project,
  needsQuery,
  selected,
  multiple,
  onChange,
  footer,
  emptyLabel
}: PeopleProps) {
  const [query, setQuery] = useState('');
  const text = useDebounced(query.trim());
  const found = useQuery({
    ...prPeopleQuery(instanceId, project, text),
    enabled: !needsQuery || text.length >= 2
  });
  const ids = new Set(selected.map((person) => person.id));
  const pick = (person: RequestPerson, close: () => void) => {
    if (!multiple) {
      onChange(ids.has(person.id) ? [] : [person]);
      close();
      return;
    }
    onChange(
      ids.has(person.id) ? selected.filter((item) => item.id !== person.id) : [...selected, person]
    );
  };
  const results = found.data ?? [];
  return (
    <PrPillPicker
      label={label}
      trigger={
        <>
          {selected.length === 0 ? (
            <span>{emptyLabel}</span>
          ) : (
            <>
              <span className='flex -space-x-1'>
                {selected.slice(0, 3).map((person) => (
                  <PersonDot key={person.id} name={person.name} size={18} />
                ))}
              </span>
              <span className='max-w-[160px] truncate text-foreground'>
                {selected.length === 1
                  ? selected[0].name
                  : `${selected.length} ${label.toLowerCase()}`}
              </span>
            </>
          )}
          <FaChevronDown size={8} />
        </>
      }
    >
      {(close) => (
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={PR_COPY.dialog.reviewersSearch}
          />
          <CommandList className='max-h-64'>
            <CommandEmpty>
              {needsQuery && text.length < 2
                ? PR_COPY.dialog.reviewersHint
                : found.isFetching || query.trim() !== text
                  ? '…'
                  : found.error
                    ? describeError(found.error)
                    : copy.noPeople}
            </CommandEmpty>
            {selected.length > 0 && text === '' && (
              <CommandGroup>
                {selected.map((person) => (
                  <CommandItem
                    key={`on:${person.id}`}
                    value={`on:${person.id}`}
                    onSelect={() => pick(person, close)}
                    className='gap-2'
                  >
                    <FaCheck size={9} />
                    <PersonDot name={person.name} />
                    <span className='truncate'>{person.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            <CommandGroup>
              {results
                .filter((person) => text !== '' || !ids.has(person.id))
                .map((person) => (
                  <CommandItem
                    key={person.id}
                    value={person.id}
                    onSelect={() => pick(person, close)}
                    className='gap-2'
                  >
                    <span className='grid w-3 place-items-center'>
                      {ids.has(person.id) && <FaCheck size={9} />}
                    </span>
                    <PersonDot name={person.name} />
                    <span className='min-w-0 flex-1 truncate'>{person.name}</span>
                    <span className='truncate text-xs text-foreground-subtle'>
                      {person.username}
                    </span>
                  </CommandItem>
                ))}
            </CommandGroup>
          </CommandList>
          {(footer || selected.length > 0) && (
            <div className='flex flex-col gap-1 border-t border-line p-1.5'>
              {selected.length > 0 && (
                <Button
                  variant='ghost'
                  size='sm'
                  className='justify-start'
                  onClick={() => onChange([])}
                >
                  {PR_COPY.dialog.clearReviewers}
                </Button>
              )}
              {footer?.(selected)}
            </div>
          )}
        </Command>
      )}
    </PrPillPicker>
  );
}
