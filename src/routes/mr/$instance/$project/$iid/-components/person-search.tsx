import { useState, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaRedo } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { Private } from '@/components/global/private';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { useDebounced } from '@/hooks/use-debounced';
import type { HostInfo } from '@/lib/hosts';
import { describeError, type VoteKind } from '@/lib/ipc';
import { prPeopleQuery } from '@/lib/pr-queries';

import { COPY } from '@/constants';

import { type Pickable } from '../-lib/use-review-people';

const copy = COPY.mr.people;

type SearchProps = {
  instanceId: number;
  projectPath: string;
  host: HostInfo;
  /** People already on the list, with what they decided. */
  current: Array<{ username: string; vote?: VoteKind }>;
  /** The author cannot review their own request. */
  author: string;
  /** Let a team such as `org/core` be typed. GitHub only. */
  teams?: boolean;
  onPick: (person: Pickable, already: VoteKind | 'asked' | null) => void;
  footer?: ReactNode;
};

/** The people search of every picker: type, see who is already there, pick. */
export function PersonSearch({
  instanceId,
  projectPath,
  host,
  current,
  author,
  teams,
  onPick,
  footer
}: SearchProps) {
  const [query, setQuery] = useState('');
  const search = useDebounced(query);
  const {
    data: found = [],
    isFetching,
    error
  } = useQuery(prPeopleQuery(instanceId, projectPath, search));
  const known = (username: string) =>
    current.find((item) => item.username.toLowerCase() === username.toLowerCase());
  const needsMore = host.kind === 'github' && query.trim().length < 2;
  const team = teams && /^[\w.-]+\/[\w.-]+$/.test(query.trim()) ? query.trim() : null;

  return (
    <Command shouldFilter={false}>
      <CommandInput value={query} onValueChange={setQuery} placeholder={copy.searchPeople} />
      <CommandList>
        <CommandEmpty>
          {needsMore
            ? copy.searchMinimum
            : isFetching
              ? COPY.mr.loading
              : error
                ? describeError(error)
                : copy.noMatches}
        </CommandEmpty>
        <CommandGroup>
          {team && (
            <CommandItem
              value={`team:${team}`}
              onSelect={() => onPick({ id: team, name: team, username: team }, null)}
              className='gap-2'
            >
              <Avatar name={team} size={20} />
              <span className='min-w-0 flex-1 truncate'>{team}</span>
            </CommandItem>
          )}
          {found.map((person) => {
            const entry = known(person.username);
            const isAuthor = person.username.toLowerCase() === author.toLowerCase();
            const voted = entry?.vote && entry.vote !== 'none' ? entry.vote : null;
            return (
              <CommandItem
                key={person.id}
                value={person.id}
                disabled={isAuthor}
                onSelect={() => onPick(person, entry ? (voted ?? 'asked') : null)}
                className='gap-2'
                data-checked={Boolean(entry)}
              >
                <Avatar name={person.name} size={20} />
                <span className='min-w-0 flex-1 truncate'>
                  <Private kind='name'>{person.name}</Private>
                  <span className='ml-1.5 text-xs text-foreground-subtle'>
                    <Private kind='name'>@{person.username}</Private>
                  </span>
                </span>
                {isAuthor ? (
                  <span className='text-xs text-foreground-subtle'>{copy.author}</span>
                ) : entry ? (
                  <span className='flex items-center gap-1 text-xs text-foreground-muted'>
                    {voted ? copy.status[host.kind][voted] : copy.alreadyAsked}
                    {voted && <FaRedo size={8} />}
                  </span>
                ) : null}
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
      {footer}
    </Command>
  );
}
