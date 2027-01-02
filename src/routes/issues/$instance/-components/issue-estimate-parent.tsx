import { useState } from 'react';

import { Link } from '@tanstack/react-router';
import { FaPen } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useDebounced } from '@/hooks/use-debounced';
import type { Issue, IssuePatch } from '@/lib/bindings.gen';
import { numberFrom, type RowChange } from '@/lib/issues-model';
import { useIssueSearch } from '@/lib/issues-queries/detail';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { StatusIcon } from '../../-components/issue-icons';
import { ValueBox } from './value-box';

type Patch = (patch: IssuePatch, change: RowChange) => void;

/** The estimate. A click opens a small box for the points; an empty box clears the estimate. */
export function EstimateValue({ issue, onPatch }: { issue: Issue; onPatch: Patch }) {
  const copy = COPY.issues.detail;
  const save = (text: string) => {
    if (text === '') {
      onPatch({ estimate: { op: 'clear' } }, { estimate: null });
      return;
    }
    const points = numberFrom(text);
    // Negative and non-numeric entries are not estimates. The box simply closes.
    if (points === null || points < 0) return;
    onPatch({ estimate: { op: 'set', value: points } }, { estimate: points });
  };
  return (
    <ValueBox
      label={copy.setEstimate}
      value={issue.estimate === null ? '' : String(issue.estimate)}
      placeholder={copy.estimatePlaceholder}
      clearLabel={copy.clearEstimate}
      numeric
      onSave={save}
    >
      <span className={cn(issue.estimate === null && 'text-foreground-subtle')}>
        {issue.estimate === null ? copy.noEstimate : COPY.issues.estimate(issue.estimate)}
      </span>
    </ValueBox>
  );
}

/** Search for an issue to be a parent. An issue cannot be its own parent, so `excludeId` hides it. */
export function ParentPicker({
  instanceId,
  excludeId,
  onChoose
}: {
  instanceId: number;
  excludeId?: number;
  onChoose: (parent: Issue | null) => void;
}) {
  const copy = COPY.issues.detail;
  const [query, setQuery] = useState('');
  const typed = useDebounced(query, 250);
  const search = useIssueSearch(instanceId, typed, true);
  // An issue cannot be its own parent.
  const rows = (
    search.searching ? [...(search.exact ? [search.exact] : []), ...search.found] : search.mine
  ).filter((row) => row.id !== excludeId);
  return (
    <Command shouldFilter={false}>
      <CommandInput value={query} onValueChange={setQuery} placeholder={copy.searchParent} />
      <CommandList>
        <CommandEmpty>
          {search.pending ? COPY.issues.pickers.loading : COPY.issues.pickers.none}
        </CommandEmpty>
        <CommandGroup>
          {rows.slice(0, 30).map((row) => (
            <CommandItem
              key={row.id}
              value={`${row.id}`}
              onSelect={() => onChoose(row)}
              className='gap-2.5 py-1.5'
            >
              <StatusIcon category={row.category} />
              <span className='shrink-0 font-mono text-xs text-foreground-subtle'>{row.key}</span>
              <span className='min-w-0 flex-1 truncate'>{row.title}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

/** The parent: a link to it, and a picker to move the issue under another one or detach it. */
export function ParentValue({
  issue,
  parent,
  onPatch
}: {
  issue: Issue;
  parent: Issue | null;
  onPatch: Patch;
}) {
  const copy = COPY.issues.detail;
  const [open, setOpen] = useState(false);
  return (
    <>
      {parent ? (
        <Link
          to='/issues/$instance/$id'
          params={{ instance: String(parent.instanceId), id: String(parent.id) }}
          className='flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-[13px] hover:bg-white/6'
        >
          <span className='font-mono text-xs text-foreground-subtle'>{parent.key}</span>
          <span className='truncate'>{parent.title}</span>
        </Link>
      ) : (
        <span className='flex min-h-8 min-w-0 flex-1 items-center px-2 text-[13px] text-foreground-subtle'>
          {copy.noParent}
        </span>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label={copy.setParent}
          data-tip={copy.setParent}
          className='grid size-8 shrink-0 place-items-center rounded-lg text-xs text-foreground-subtle transition-colors outline-none hover:bg-white/6 hover:text-foreground motion-reduce:transition-none'
        >
          <FaPen size={10} />
        </PopoverTrigger>
        <PopoverContent align='end' className='w-72 gap-0 p-0'>
          {open && (
            <ParentPicker
              instanceId={issue.instanceId}
              excludeId={issue.id}
              onChoose={(next) => {
                setOpen(false);
                if (next)
                  onPatch({ parentId: { op: 'set', value: next.id } }, { parentId: next.id });
              }}
            />
          )}
          {parent && (
            <div className='border-t border-white/8 p-1.5'>
              <Button
                variant='ghost'
                size='sm'
                className='w-full justify-start'
                onClick={() => {
                  setOpen(false);
                  onPatch({ parentId: { op: 'clear' } }, { parentId: null });
                }}
              >
                {copy.clearParent}
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>
    </>
  );
}
