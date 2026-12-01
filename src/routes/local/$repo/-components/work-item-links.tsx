import { useEffect, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaPlus, FaTimes } from 'react-icons/fa';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { commands } from '@/lib/ipc';
import { baseFilter } from '@/lib/issues-model';
import { issueDetailQuery, issueListQuery, useIssueFixtures } from '@/lib/issues-queries';
import { cn } from '@/lib/utils';
import { branchWorkItemIds } from '@/lib/work-items';

import { COPY } from '@/constants';

import { PriorityIcon, StatusIcon } from '../../../issues/-components/issue-icons';

const copy = COPY.localRepo.commit.workItems;

/** A chosen work item. Its title is read once, so the chip says more than a number. */
function Chip({
  instanceId,
  id,
  onRemove
}: {
  instanceId: number;
  id: number;
  onRemove: () => void;
}) {
  const fixtures = useIssueFixtures();
  const { data } = useQuery(issueDetailQuery(fixtures, instanceId, id));
  const issue = data?.issue;
  return (
    <span className='inline-flex h-6 max-w-full items-center gap-1.5 rounded-md bg-secondary pr-1 pl-2 text-xs'>
      {issue && <StatusIcon category={issue.category} size={11} />}
      <span className='font-mono text-foreground-muted'>#{id}</span>
      {issue && <span className='max-w-[180px] truncate'>{issue.title}</span>}
      <button
        type='button'
        aria-label={copy.remove(id)}
        onClick={onRemove}
        className='grid size-4 place-items-center rounded text-foreground-subtle hover:text-foreground'
      >
        <FaTimes size={9} />
      </button>
    </span>
  );
}

/** A work item the branch name points at, offered with one click when it is a real one. */
function Suggestion({
  instanceId,
  id,
  onAdd
}: {
  instanceId: number;
  id: number;
  onAdd: () => void;
}) {
  const fixtures = useIssueFixtures();
  const { data } = useQuery({ ...issueDetailQuery(fixtures, instanceId, id), retry: false });
  // A number in a branch name is often not a work item, so nothing shows until it is found.
  if (!data) return null;
  return (
    <button
      type='button'
      onClick={onAdd}
      data-tip={copy.fromBranch}
      className='inline-flex h-6 max-w-full items-center gap-1.5 rounded-md border border-dashed border-white/15 px-2 text-xs text-foreground-muted transition-colors hover:border-white/30 hover:text-foreground'
    >
      <FaPlus size={8} />
      <span className='font-mono'>#{id}</span>
      <span className='max-w-[160px] truncate'>{data.issue.title}</span>
    </button>
  );
}

function Picker({
  instanceId,
  project,
  chosen,
  onAdd
}: {
  instanceId: number;
  project: string;
  chosen: number[];
  onAdd: (id: number) => void;
}) {
  const fixtures = useIssueFixtures();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearched(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  // With nothing typed, the work assigned to the user comes first, since that is what a commit is for.
  const { data: page, isFetching } = useQuery({
    ...issueListQuery(fixtures, instanceId, {
      ...baseFilter(searched === '' ? 'assigned' : 'all', false),
      query: searched === '' || /^\d+$/.test(searched) ? null : searched,
      project
    }),
    enabled: open
  });
  const issues = page?.issues ?? [];
  const typedId = /^#?(\d{1,9})$/.exec(query.trim())?.[1];
  const shown = issues.filter((issue) => !chosen.includes(issue.id)).slice(0, 30);
  const choose = (id: number) => {
    onAdd(id);
    setQuery('');
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={copy.add}
        data-tip={copy.add}
        className='grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-white/8 hover:text-foreground'
      >
        <FaPlus size={10} />
      </PopoverTrigger>
      <PopoverContent align='end' side='top' className='w-96 p-0'>
        <Command shouldFilter={false}>
          <CommandInput value={query} onValueChange={setQuery} placeholder={copy.find} />
          <CommandList>
            {shown.length === 0 && !typedId && (
              <CommandEmpty>{isFetching ? copy.searching : copy.none}</CommandEmpty>
            )}
            {typedId && !chosen.includes(Number(typedId)) && (
              <CommandGroup>
                <CommandItem value={`link ${typedId}`} onSelect={() => choose(Number(typedId))}>
                  <FaPlus size={10} className='text-foreground-subtle' />
                  <span className='min-w-0 flex-1 truncate'>{copy.linkNumber(typedId)}</span>
                </CommandItem>
              </CommandGroup>
            )}
            {shown.length > 0 && (
              <CommandGroup heading={searched === '' ? copy.assignedToYou : copy.results}>
                {shown.map((issue) => (
                  <CommandItem
                    key={issue.id}
                    value={`${issue.id} ${issue.title}`}
                    onSelect={() => choose(issue.id)}
                  >
                    <PriorityIcon priority={issue.priority} size={13} />
                    <span className='w-12 shrink-0 font-mono text-xs text-foreground-subtle'>
                      {issue.key}
                    </span>
                    <StatusIcon category={issue.category} size={13} />
                    <span className='min-w-0 flex-1 truncate'>{issue.title}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Link a commit to Azure DevOps work items. The chosen ones go into the commit message as
 * `#id`, which Azure reads when the commit is pushed. A number in the branch name is offered as a
 * one-click suggestion. It only shows for a repo whose `origin` is a connected Azure organisation.
 */
export function WorkItemLinks({
  repoId,
  branch,
  chosen,
  onChange
}: {
  repoId: number;
  branch: string | undefined;
  chosen: number[];
  onChange: (ids: number[]) => void;
}) {
  const { data: target } = useQuery({
    queryKey: ['repo-work-items', repoId],
    queryFn: () => commands.getRepoWorkItems(repoId),
    staleTime: 5 * 60_000
  });
  const fixtures = useIssueFixtures();
  if (!target && !fixtures) return null;
  const instanceId = target?.instanceId ?? 0;
  const suggested = branchWorkItemIds(branch)
    .filter((id) => !chosen.includes(id))
    .slice(0, 2);
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5')}>
      <span className='text-xs text-foreground-subtle'>{copy.label}</span>
      {chosen.map((id) => (
        <Chip
          key={id}
          instanceId={instanceId}
          id={id}
          onRemove={() => onChange(chosen.filter((item) => item !== id))}
        />
      ))}
      {suggested.map((id) => (
        <Suggestion
          key={id}
          instanceId={instanceId}
          id={id}
          onAdd={() => onChange([...chosen, id])}
        />
      ))}
      <span className='flex-1' />
      <Picker
        instanceId={instanceId}
        project={target?.project ?? ''}
        chosen={chosen}
        onAdd={(id) => onChange([...chosen, id])}
      />
    </div>
  );
}
