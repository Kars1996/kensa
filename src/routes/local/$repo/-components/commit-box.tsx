import { useEffect, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaPlus, FaTimes } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { useRepoActions } from '@/hooks/use-repo-actions';
import { commands, type Contributor } from '@/lib/ipc';
import { contributorsQuery, statusQuery } from '@/lib/queries';
import { chosenWorkItems, rememberWorkItems, withWorkItemsLine } from '@/lib/work-items';

import { COPY } from '@/constants';

import { WorkItemLinks } from './work-item-links';

const formatPerson = (person: Contributor) => `${person.name} <${person.email}>`;

/** What was typed, as a co-author line, if it is an address or "Name <address>". Otherwise `null`. */
function parseTyped(text: string): string | null {
  const value = text.trim();
  const named = value.match(/^(.+?)\s*<([^<>\s]+@[^<>\s]+)>$/);
  if (named?.[1] && named[2]) return `${named[1].trim()} <${named[2]}>`;
  if (/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value)) {
    return `${value.split('@')[0]} <${value}>`;
  }
  return null;
}

function CoAuthorPicker({
  repoId,
  chosen,
  onAdd
}: {
  repoId: number;
  chosen: string[];
  onAdd: (person: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  // The hosts are asked once the typing pauses, so each key does not send a request.
  useEffect(() => {
    const timer = setTimeout(() => setSearched(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  // Reading authors can be slow in a big repo, so it waits until the picker opens.
  const { data: people = [] } = useQuery({ ...contributorsQuery(repoId), enabled: open });
  const { data: hosted = [], isFetching } = useQuery({
    queryKey: ['people', searched],
    queryFn: () => commands.searchPeople(searched),
    enabled: open && searched.length >= 2,
    staleTime: 60_000
  });
  const needle = query.trim().toLowerCase();
  const known = people
    .filter((person) => !chosen.includes(formatPerson(person)))
    .filter(
      (person) =>
        needle === '' ||
        person.name.toLowerCase().includes(needle) ||
        person.email.toLowerCase().includes(needle)
    );
  const knownEmails = new Set(people.map((person) => person.email.toLowerCase()));
  const onHosts = hosted.filter(
    (person) =>
      !knownEmails.has(person.email.toLowerCase()) &&
      !chosen.includes(`${person.name} <${person.email}>`)
  );
  // Anything typed as an address, or as "Name <address>", can be added as it is.
  const typed = parseTyped(query);
  const choose = (person: string) => {
    onAdd(person);
    setQuery('');
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={COPY.localRepo.commit.addCoAuthor}
        data-tip={COPY.localRepo.commit.addCoAuthor}
        className='grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-white/8 hover:text-foreground'
      >
        <FaPlus size={10} />
      </PopoverTrigger>
      <PopoverContent align='end' side='top' className='w-80 p-0'>
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={COPY.localRepo.commit.findPerson}
          />
          <CommandList>
            {known.length === 0 && onHosts.length === 0 && !typed && (
              <CommandEmpty>
                {isFetching ? COPY.localRepo.commit.searching : COPY.localRepo.commit.noPeople}
              </CommandEmpty>
            )}
            {typed && (
              <CommandGroup>
                <CommandItem value={`add ${typed}`} onSelect={() => choose(typed)}>
                  <FaPlus size={10} className='text-foreground-subtle' />
                  <span className='min-w-0 flex-1 truncate'>
                    {COPY.localRepo.commit.addTyped(typed)}
                  </span>
                </CommandItem>
              </CommandGroup>
            )}
            {known.length > 0 && (
              <CommandGroup heading={COPY.localRepo.commit.inRepo}>
                {known.map((person) => (
                  <CommandItem
                    key={person.email}
                    value={formatPerson(person)}
                    onSelect={() => choose(formatPerson(person))}
                  >
                    <span className='min-w-0 flex-1 truncate'>{person.name}</span>
                    <span className='truncate text-xs text-foreground-subtle'>{person.email}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {onHosts.length > 0 && (
              <CommandGroup heading={COPY.localRepo.commit.onHosts}>
                {onHosts.map((person) => (
                  <CommandItem
                    key={`${person.host}:${person.email}`}
                    value={`${person.host} ${person.email}`}
                    onSelect={() => choose(`${person.name} <${person.email}>`)}
                  >
                    <span className='min-w-0 flex-1 truncate'>{person.name}</span>
                    <span className='shrink-0 text-xs text-foreground-subtle'>{person.host}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {isFetching && (known.length > 0 || onHosts.length > 0) && (
              <p className='px-3 py-2 text-xs text-foreground-subtle'>
                {COPY.localRepo.commit.searching}
              </p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Summary, description and co-authors for the staged changes, plus the commit button. */
export function CommitBox({ repoId }: { repoId: number }) {
  const { data: status } = useQuery(statusQuery(repoId));
  const { commit, stage } = useRepoActions(repoId);
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [coAuthors, setCoAuthors] = useState<string[]>([]);
  const branchName = status?.branch ?? undefined;
  // Work items stay chosen across the commits of a branch, so they are kept by repo and branch.
  const [workItemsFor, setWorkItemsFor] = useState(() => ({
    key: `${repoId}:${branchName ?? ''}`,
    ids: chosenWorkItems(repoId, branchName)
  }));
  const workItemsKey = `${repoId}:${branchName ?? ''}`;
  const workItems =
    workItemsFor.key === workItemsKey ? workItemsFor.ids : chosenWorkItems(repoId, branchName);
  const setWorkItems = (ids: number[]) => {
    rememberWorkItems(repoId, branchName, ids);
    setWorkItemsFor({ key: workItemsKey, ids });
  };

  const stagedCount = status?.staged.length ?? 0;
  const unstagedCount = status?.unstaged.length ?? 0;
  // With nothing staged, a commit takes every change, so a message is all that is needed.
  const stagesAll = stagedCount === 0 && unstagedCount > 0;
  const canCommit =
    (stagedCount > 0 || unstagedCount > 0) &&
    summary.trim().length > 0 &&
    !commit.isPending &&
    !stage.isPending;
  const branch = status?.branch;

  const submit = () => {
    if (!canCommit) return;
    const send = () =>
      commit.mutate(
        { summary, description: withWorkItemsLine(description, workItems), coAuthors },
        {
          onSuccess: () => {
            setSummary('');
            setDescription('');
            setCoAuthors([]);
          }
        }
      );
    if (stagesAll) stage.mutate([], { onSuccess: send });
    else send();
  };

  return (
    <div className='flex flex-col gap-2 border-t border-white/6 p-2.5'>
      <Input
        value={summary}
        onChange={(event) => setSummary(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit();
        }}
        placeholder={COPY.localRepo.commit.summary}
        className='h-8 bg-well text-[13px]'
      />
      <Textarea
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        placeholder={COPY.localRepo.commit.description}
        rows={3}
        className='min-h-[64px] resize-none bg-well text-[13px]'
      />
      <div className='flex flex-wrap items-center gap-1.5'>
        <span className='text-xs text-foreground-subtle'>{COPY.localRepo.commit.coAuthors}</span>
        {coAuthors.map((person) => (
          <span
            key={person}
            className='inline-flex h-6 max-w-full items-center gap-1 rounded-md bg-secondary pr-1 pl-2 text-xs'
          >
            <span className='truncate'>{person.split(' <')[0]}</span>
            <button
              type='button'
              aria-label={COPY.localRepo.commit.removeCoAuthor}
              onClick={() => setCoAuthors((list) => list.filter((item) => item !== person))}
              className='grid size-4 place-items-center rounded text-foreground-subtle hover:text-foreground'
            >
              <FaTimes size={9} />
            </button>
          </span>
        ))}
        <span className='flex-1' />
        <CoAuthorPicker
          repoId={repoId}
          chosen={coAuthors}
          onAdd={(person) => setCoAuthors((list) => [...list, person])}
        />
      </div>
      <WorkItemLinks
        repoId={repoId}
        branch={branchName}
        chosen={workItems}
        onChange={setWorkItems}
      />
      {stagesAll && (
        <p className='text-xs text-foreground-subtle'>
          {COPY.localRepo.commit.stagesAll(unstagedCount)}
        </p>
      )}
      <Button disabled={!canCommit} onClick={submit} className='h-8 w-full'>
        {branch ? COPY.localRepo.commit.button(branch) : COPY.localRepo.commit.buttonDetached}
      </Button>
    </div>
  );
}
