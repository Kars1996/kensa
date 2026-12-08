import { useState, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaCheck, FaChevronDown, FaCodeBranch, FaPlus, FaTimes } from 'react-icons/fa';

import { WorkItemPicker } from '@/components/global/work-item-picker';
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
import { useDebounced } from '@/hooks/use-debounced';
import type { BranchRange, Issue, RequestPerson } from '@/lib/bindings.gen';
import { describeError } from '@/lib/ipc';
import { initials } from '@/lib/people';
import { prBranchesQuery, prLabelsQuery, prPeopleQuery } from '@/lib/pr-queries';
import { cn } from '@/lib/utils';

import { PR_COPY } from '@/constants';

const copy = PR_COPY.dialog;

/** The look of a property pill, the same as the one the issue dialog uses. */
export const PILL =
  'inline-flex h-8 items-center gap-2 rounded-[10px] bg-surface-1 px-2.5 text-[13px] text-foreground-muted ring-1 ring-line transition-colors outline-none hover:text-foreground data-popup-open:text-foreground';

/** A pill that opens a popover. */
export function PillPicker({
  label,
  trigger,
  width = 'w-72',
  children
}: {
  label: string;
  trigger: ReactNode;
  width?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger aria-label={label} className={PILL}>
        {trigger}
      </PopoverTrigger>
      <PopoverContent align='start' className={cn(width, 'gap-0 p-0')}>
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}

/** A switch shaped like a pill: it lights up when on. */
export function TogglePill({
  on,
  onChange,
  label,
  hint,
  disabled
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type='button'
      role='switch'
      aria-checked={on}
      disabled={disabled}
      data-tip={hint}
      onClick={() => onChange(!on)}
      className={cn(
        PILL,
        'disabled:opacity-50',
        on && 'bg-accent/15 text-foreground ring-accent/40'
      )}
    >
      <span
        className={cn(
          'grid size-3.5 place-items-center rounded-full ring-1 ring-white/20',
          on && 'bg-accent text-accent-foreground ring-0'
        )}
      >
        {on && <FaCheck size={7} />}
      </span>
      {label}
    </button>
  );
}

/** Two letters in a circle, for a person with no picture. */
export function PersonDot({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <span
      style={{ width: size, height: size, fontSize: size * 0.45 }}
      className='grid shrink-0 place-items-center rounded-full bg-surface-3 font-medium text-foreground-muted'
    >
      {initials(name)}
    </span>
  );
}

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
    <PillPicker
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
    </PillPicker>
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
    <PillPicker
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
    </PillPicker>
  );
}

export function LabelsPicker({
  instanceId,
  project,
  selected,
  onChange
}: {
  instanceId: number;
  project: string;
  selected: string[];
  onChange: (labels: string[]) => void;
}) {
  const labels = useQuery(prLabelsQuery(instanceId, project));
  return (
    <PillPicker
      label={copy.labels}
      trigger={
        <>
          <span className={cn(selected.length > 0 && 'text-foreground')}>
            {selected.length === 0 ? copy.labelsNone : selected.slice(0, 2).join(', ')}
          </span>
          {selected.length > 2 && <span className='text-xs'>+{selected.length - 2}</span>}
          <FaChevronDown size={8} />
        </>
      }
    >
      {() => (
        <Command>
          <CommandInput placeholder={copy.labelsSearch} />
          <CommandList className='max-h-64'>
            <CommandEmpty>{labels.isPending ? '…' : copy.labelsNone}</CommandEmpty>
            <CommandGroup>
              {(labels.data ?? []).map((label) => {
                const on = selected.includes(label.name);
                return (
                  <CommandItem
                    key={label.name}
                    value={label.name}
                    onSelect={() =>
                      onChange(
                        on
                          ? selected.filter((name) => name !== label.name)
                          : [...selected, label.name]
                      )
                    }
                    className='gap-2'
                  >
                    <span className='grid w-3 place-items-center'>
                      {on && <FaCheck size={9} />}
                    </span>
                    <span
                      className='size-2.5 shrink-0 rounded-full'
                      style={{
                        background: label.color.startsWith('#') ? label.color : `#${label.color}`
                      }}
                    />
                    <span className='truncate'>{label.name}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      )}
    </PillPicker>
  );
}

/** Azure DevOps work items, linked by the host when the request is created. */
export function WorkItemsPicker({
  instanceId,
  items,
  onChange
}: {
  instanceId: number;
  items: Issue[];
  onChange: (items: Issue[]) => void;
}) {
  return (
    <div className='flex flex-wrap items-center gap-1.5'>
      {items.map((item) => (
        <span
          key={item.id}
          className='inline-flex h-8 max-w-[260px] items-center gap-1.5 rounded-[10px] bg-surface-1 pr-1 pl-2.5 text-[13px] ring-1 ring-line'
        >
          <span className='font-mono text-xs text-foreground-subtle'>{item.key}</span>
          <span className='truncate'>{item.title}</span>
          <button
            type='button'
            aria-label={`Unlink ${item.key}`}
            onClick={() => onChange(items.filter((other) => other.id !== item.id))}
            className='grid size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground'
          >
            <FaTimes size={9} />
          </button>
        </span>
      ))}
      <PillPicker
        label={copy.workItems}
        width='w-96'
        trigger={
          <>
            <FaPlus size={9} />
            {items.length === 0 ? copy.workItems : null}
          </>
        }
      >
        {(close) => (
          <WorkItemPicker
            instanceId={instanceId}
            linked={items.map((item) => item.id)}
            onPick={(issue) => {
              onChange([...items, issue]);
              close();
            }}
          />
        )}
      </PillPicker>
    </div>
  );
}

/** GitHub and GitLab close an issue from a `Closes #n` line. This adds the numbers. */
export function ClosesPicker({
  numbers,
  onChange
}: {
  numbers: number[];
  onChange: (numbers: number[]) => void;
}) {
  const [text, setText] = useState('');
  const add = (close: () => void) => {
    const value = Number(text.replace(/\D/g, ''));
    if (value > 0 && !numbers.includes(value)) onChange([...numbers, value]);
    setText('');
    close();
  };
  return (
    <div className='flex flex-wrap items-center gap-1.5'>
      {numbers.map((number) => (
        <span
          key={number}
          className='inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-surface-1 pr-1 pl-2.5 text-[13px] ring-1 ring-line'
        >
          <span className='text-foreground-subtle'>{copy.closes}</span>
          <span className='font-mono'>#{number}</span>
          <button
            type='button'
            aria-label={`Remove #${number}`}
            onClick={() => onChange(numbers.filter((item) => item !== number))}
            className='grid size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground'
          >
            <FaTimes size={9} />
          </button>
        </span>
      ))}
      <PillPicker
        label={copy.closes}
        width='w-64'
        trigger={
          <>
            <FaPlus size={9} />
            {numbers.length === 0 ? `${copy.closes} #…` : null}
          </>
        }
      >
        {(close) => (
          <div className='flex flex-col gap-2 p-2.5'>
            <div className='flex gap-2'>
              <Input
                autoFocus
                value={text}
                inputMode='numeric'
                placeholder={copy.closesPlaceholder}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    event.stopPropagation();
                    add(close);
                  }
                }}
              />
              <Button size='sm' onClick={() => add(close)}>
                {copy.closesAdd}
              </Button>
            </div>
            <p className='field-hint'>{copy.closesHint}</p>
          </div>
        )}
      </PillPicker>
    </div>
  );
}

/** The commits and files the request would hold, read from the clone. */
export function ChangesCard({
  range,
  pending
}: {
  range: BranchRange | undefined;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const commits = range?.commits ?? [];
  const files = range?.files ?? [];
  const added = files.reduce((sum, file) => sum + file.added, 0);
  const removed = files.reduce((sum, file) => sum + file.removed, 0);
  return (
    <div className='rounded-[14px] bg-surface-1 ring-1 ring-line'>
      <button
        type='button'
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className='flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-[13px] outline-none'
      >
        <span className='font-medium'>{copy.changes}</span>
        {range && range.base !== null && (
          <span className='text-foreground-muted'>
            {copy.commits(commits.length)} · {copy.files(files.length)}
            {files.length > 0 && (
              <>
                {' · '}
                <span className='text-positive'>+{added}</span>{' '}
                <span className='text-negative'>−{removed}</span>
              </>
            )}
          </span>
        )}
        {pending && <span className='text-foreground-subtle'>…</span>}
        <FaChevronDown
          size={9}
          className={cn(
            'ml-auto text-foreground-subtle transition-transform',
            open && 'rotate-180'
          )}
        />
      </button>
      {open && (
        <div className='flex flex-col gap-3 border-t border-line-subtle px-3.5 py-3'>
          {range?.base === null && <p className='text-xs text-foreground-muted'>{copy.noBase}</p>}
          {range && range.base !== null && commits.length === 0 && (
            <p className='text-xs text-foreground-muted'>{copy.noCommits}</p>
          )}
          {commits.length > 0 && (
            <ul className='flex flex-col gap-1'>
              {commits.slice(0, all ? undefined : 6).map((commit) => (
                <li key={commit.sha} className='flex items-baseline gap-2 text-[13px]'>
                  <span className='font-mono text-xs text-foreground-subtle'>
                    {commit.shortSha}
                  </span>
                  <span className='truncate'>{commit.summary}</span>
                </li>
              ))}
            </ul>
          )}
          {files.length > 0 && (
            <ul className='flex flex-col gap-0.5'>
              {files.slice(0, all ? undefined : 8).map((file) => (
                <li key={file.path} className='flex items-baseline gap-2 text-xs'>
                  <span className='min-w-0 flex-1 truncate font-mono text-foreground-muted'>
                    {file.path}
                  </span>
                  {file.binary ? (
                    <span className='text-foreground-subtle'>{copy.binary}</span>
                  ) : (
                    <>
                      <span className='text-positive'>+{file.added}</span>
                      <span className='text-negative'>−{file.removed}</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {(commits.length > 6 || files.length > 8) && (
            <button
              type='button'
              onClick={() => setAll(!all)}
              className='self-start text-xs text-foreground-muted hover:text-foreground'
            >
              {all ? '−' : '+'} {all ? 'Show less' : 'Show all'}
            </button>
          )}
          <p className='text-xs text-foreground-subtle'>
            {copy.previewSource}
            {range?.truncated ? ` ${copy.previewTruncated}` : ''}
          </p>
        </div>
      )}
    </div>
  );
}
