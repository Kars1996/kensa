import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaCheck, FaChevronDown, FaCodeBranch } from 'react-icons/fa';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { useDebounced } from '@/hooks/use-debounced';
import { prBranchesQuery } from '@/lib/pr-queries';

import { PR_COPY } from '@/constants';

import { PrPillPicker } from './pill-picker';

const copy = PR_COPY.dialog;

/** The target branch: a pill with a searchable list. The clone's branches show first, and typing asks the host. */
export function BranchPicker({
  repoId,
  value,
  exclude,
  branches,
  onChange
}: {
  repoId: number;
  value: string;
  /** The source branch, which cannot be its own target. */
  exclude: string;
  branches: string[];
  onChange: (branch: string) => void;
}) {
  const [query, setQuery] = useState('');
  const text = useDebounced(query.trim());
  const host = useQuery({ ...prBranchesQuery(repoId, text), enabled: text !== '' });
  const local = branches.filter((name) => name.toLowerCase().includes(query.trim().toLowerCase()));
  const listed = [
    ...new Set([...local, ...(text === query.trim() ? (host.data ?? []) : [])])
  ].filter((name) => name !== exclude);
  return (
    <PrPillPicker
      label={copy.target}
      trigger={
        <>
          <FaCodeBranch size={11} />
          <span className='max-w-[200px] truncate font-medium text-foreground'>{value}</span>
          <FaChevronDown size={8} />
        </>
      }
    >
      {(close) => (
        <Command shouldFilter={false}>
          <CommandInput value={query} onValueChange={setQuery} placeholder={copy.targetSearch} />
          <CommandList className='max-h-64'>
            <CommandEmpty>
              {host.isFetching || query.trim() !== text ? copy.searchingBranches : copy.noBranches}
            </CommandEmpty>
            <CommandGroup>
              {listed.map((name) => (
                <CommandItem
                  key={name}
                  value={name}
                  onSelect={() => {
                    onChange(name);
                    close();
                  }}
                  className='gap-2'
                >
                  <span className='grid w-3 place-items-center'>
                    {name === value && <FaCheck size={9} />}
                  </span>
                  <span className='truncate'>{name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      )}
    </PrPillPicker>
  );
}
