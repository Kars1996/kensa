import { useState, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaCheck, FaPlus, FaRedo, FaTimes } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { Card } from '@/components/global/card';
import { Private } from '@/components/global/private';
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
import { useMergeRequestActions } from '@/hooks/use-merge-request-actions';
import { useReviewPeople, type Pickable } from '@/hooks/use-review-people';
import type { HostInfo } from '@/lib/hosts';
import {
  describeError,
  type MergeRequestDetail,
  type Milestone,
  type Person,
  type VoteKind
} from '@/lib/ipc';
import { prLabelsQuery, prPeopleQuery } from '@/lib/pr-queries';
import { milestonesQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { VoteGlyph } from './vote-glyph';

const copy = COPY.mr.people;

const ICON_BUTTON =
  'hidden size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground group-hover/person:grid focus-visible:grid';

const ADD_BUTTON =
  'grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-surface-3 hover:text-foreground';

/** One row of the details card: a small title with an add button, then the content or an empty line. */
function Section({
  title,
  action,
  empty,
  children
}: {
  title: string;
  action?: ReactNode;
  /** The line shown when there is nothing yet. Leave it out when children are always there. */
  empty?: string | false;
  children?: ReactNode;
}) {
  return (
    <div className='px-4 py-3 not-first:edge-t'>
      <div className='mb-1.5 flex h-6 items-center'>
        <h3 className='flex-1 text-xs font-medium text-foreground-subtle'>{title}</h3>
        {action}
      </div>
      {empty ? <p className='text-[13px] text-foreground-subtle'>{empty}</p> : children}
    </div>
  );
}

/** The card that holds reviewers, assignees, labels and the milestone, with what each host has. */
export function DetailsCard({ children }: { children: ReactNode }) {
  return (
    <Card title={copy.details} bodyClassName='p-0'>
      {children}
    </Card>
  );
}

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

type ReviewerPickerProps = {
  detail: MergeRequestDetail;
  host: HostInfo;
  instanceId: number;
  projectId: number;
  iid: number;
  /** Called after someone was picked, so a menu or a popover can close. */
  onDone?: () => void;
};

/** The reviewer picker: search, mark as required where the host allows it, pick to ask or ask again. */
export function ReviewerPicker({
  detail,
  host,
  instanceId,
  projectId,
  iid,
  onDone
}: ReviewerPickerProps) {
  const people = useReviewPeople(instanceId, projectId, iid);
  const { rerequest } = useMergeRequestActions(instanceId, projectId, iid);
  const [required, setRequired] = useState(false);
  const current = reviewerEntries(detail).map((entry) => ({
    username: entry.person.username,
    vote: entry.vote
  }));
  return (
    <PersonSearch
      instanceId={instanceId}
      projectPath={detail.row.projectPath}
      host={host}
      current={current}
      author={detail.row.author.username}
      teams={host.kind === 'github'}
      onPick={(who, already) => {
        if (already === null) {
          people.addReviewer.mutate({ who, required: host.requiredReviewers && required });
        } else if (already === 'asked') {
          people.removeReviewer.mutate(who);
        } else {
          rerequest.mutate(who.username);
        }
        onDone?.();
      }}
      footer={
        host.requiredReviewers ? (
          <label className='flex h-9 cursor-pointer items-center gap-2 px-3 text-[13px] text-foreground-muted edge-t'>
            <input
              type='checkbox'
              checked={required}
              onChange={(event) => setRequired(event.target.checked)}
              className='size-3.5 accent-[var(--primary)]'
            />
            {copy.addAsRequired}
          </label>
        ) : undefined
      }
    />
  );
}

/** What each reviewer decided. Hosts without a vote per person fall back to the reviewer list. */
export function reviewerEntries(detail: MergeRequestDetail) {
  if (detail.reviewerVotes.length > 0) return detail.reviewerVotes;
  const approved = new Set(detail.approvals?.approvedBy.map((person) => person.username));
  return detail.reviewers.map((person) => ({
    person,
    vote: (approved.has(person.username) ? 'approved' : 'none') as VoteKind,
    required: false
  }));
}

type PanelProps = {
  detail: MergeRequestDetail;
  host: HostInfo;
  instanceId: number;
  projectId: number;
  iid: number;
};

function asPickable(person: Person): Pickable {
  return { id: String(person.id), name: person.name, username: person.username };
}

/** Reviewers with the host's own words, a picker, and a hover button to ask again or remove. */
export function ReviewersSection({ detail, host, instanceId, projectId, iid }: PanelProps) {
  const [open, setOpen] = useState(false);
  const people = useReviewPeople(instanceId, projectId, iid);
  const { rerequest } = useMergeRequestActions(instanceId, projectId, iid);
  const entries = reviewerEntries(detail);
  const isOpen = detail.state === 'opened';
  const status = copy.status[host.kind];
  return (
    <Section
      title={copy.reviewers}
      empty={entries.length === 0 && copy.noReviewers}
      action={
        isOpen ? (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              aria-label={copy.add(copy.reviewers)}
              data-tip={copy.requestReviewHint}
              className={ADD_BUTTON}
            >
              <FaPlus size={10} />
            </PopoverTrigger>
            <PopoverContent align='end' className='w-80 p-0'>
              <ReviewerPicker
                detail={detail}
                host={host}
                instanceId={instanceId}
                projectId={projectId}
                iid={iid}
                onDone={() => setOpen(false)}
              />
            </PopoverContent>
          </Popover>
        ) : undefined
      }
    >
      <ul className='flex flex-col gap-1'>
        {entries.map(({ person, vote, required }) => {
          // GitHub can only take back a request that is still open. A review that was given stays.
          const removable = isOpen && !(host.kind === 'github' && vote !== 'none');
          return (
            <li
              key={person.username}
              className='group/person flex min-h-7 items-center gap-2 text-[13px]'
            >
              <Avatar name={person.name} instanceId={instanceId} src={person.avatarUrl} size={22} />
              <span className='min-w-0 truncate'>
                <Private kind='name'>{person.name}</Private>
              </span>
              {host.requiredReviewers && (
                <button
                  type='button'
                  disabled={!isOpen || people.setRequired.isPending}
                  data-tip={required ? copy.makeOptional : copy.makeRequired}
                  aria-label={required ? copy.makeOptional : copy.makeRequired}
                  onClick={() =>
                    people.setRequired.mutate({ who: asPickable(person), required: !required })
                  }
                  className={cn(
                    'rounded px-1.5 py-px text-[10.5px] transition-colors',
                    required
                      ? 'bg-warning/15 text-warning'
                      : 'bg-surface-3 text-foreground-subtle hover:text-foreground'
                  )}
                >
                  {required ? copy.required : copy.optional}
                </button>
              )}
              <span className='flex-1' />
              {isOpen && vote !== 'none' && (
                <button
                  type='button'
                  aria-label={copy.askAgain}
                  data-tip={copy.askAgain}
                  onClick={() => rerequest.mutate(person.username)}
                  className={ICON_BUTTON}
                >
                  <FaRedo size={9} />
                </button>
              )}
              {removable && (
                <button
                  type='button'
                  aria-label={copy.remove(person.name)}
                  data-tip={copy.remove(person.name)}
                  onClick={() => people.removeReviewer.mutate(asPickable(person))}
                  className={ICON_BUTTON}
                >
                  <FaTimes size={9} />
                </button>
              )}
              <span className='flex items-center gap-1 text-xs text-foreground-subtle'>
                <span className='hidden sm:inline'>{status[vote]}</span>
                <VoteGlyph vote={vote} label={status[vote]} />
              </span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** Assignees, for the hosts that have them. */
export function AssigneesSection({ detail, host, instanceId, projectId, iid }: PanelProps) {
  const [open, setOpen] = useState(false);
  const people = useReviewPeople(instanceId, projectId, iid);
  const isOpen = detail.state === 'opened';
  return (
    <Section
      title={copy.assignees}
      empty={detail.assignees.length === 0 && copy.noAssignees}
      action={
        isOpen ? (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger aria-label={copy.add(copy.assignees)} className={ADD_BUTTON}>
              <FaPlus size={10} />
            </PopoverTrigger>
            <PopoverContent align='end' className='w-80 p-0'>
              <PersonSearch
                instanceId={instanceId}
                projectPath={detail.row.projectPath}
                host={host}
                current={detail.assignees}
                author=''
                onPick={(who, already) => {
                  if (already === null) people.addAssignee.mutate(who);
                  else people.removeAssignee.mutate(who);
                  setOpen(false);
                }}
              />
            </PopoverContent>
          </Popover>
        ) : undefined
      }
    >
      <ul className='flex flex-col gap-1'>
        {detail.assignees.map((person) => (
          <li
            key={person.username}
            className='group/person flex min-h-7 items-center gap-2 text-[13px]'
          >
            <Avatar name={person.name} instanceId={instanceId} src={person.avatarUrl} size={22} />
            <span className='min-w-0 truncate'>
              <Private kind='name'>{person.name}</Private>
            </span>
            <span className='flex-1' />
            {isOpen && (
              <button
                type='button'
                aria-label={copy.remove(person.name)}
                data-tip={copy.remove(person.name)}
                onClick={() => people.removeAssignee.mutate(asPickable(person))}
                className={ICON_BUTTON}
              >
                <FaTimes size={9} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Labels. Any text can be added, since every host makes a label that does not exist yet. */
export function LabelsSection({ detail, instanceId, projectId, iid }: PanelProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const people = useReviewPeople(instanceId, projectId, iid);
  const { data: all = [] } = useQuery({
    ...prLabelsQuery(instanceId, detail.row.projectPath),
    enabled: open
  });
  const chosen = new Set(detail.labels);
  const toggle = (name: string) =>
    people.setLabels.mutate(
      chosen.has(name) ? detail.labels.filter((label) => label !== name) : [...detail.labels, name]
    );
  const colorOf = (name: string) => all.find((label) => label.name === name)?.color;
  const typed = query.trim();
  const canCreate =
    typed !== '' && !all.some((label) => label.name.toLowerCase() === typed.toLowerCase());
  return (
    <Section
      title={copy.labels}
      empty={detail.labels.length === 0 && copy.noLabels}
      action={
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setQuery('');
          }}
        >
          <PopoverTrigger aria-label={copy.add(copy.labels)} className={ADD_BUTTON}>
            <FaPlus size={10} />
          </PopoverTrigger>
          <PopoverContent align='end' className='w-72 p-0'>
            <Command>
              <CommandInput
                value={query}
                onValueChange={setQuery}
                placeholder={copy.searchLabels}
              />
              <CommandList>
                <CommandEmpty>{copy.noMatches}</CommandEmpty>
                <CommandGroup>
                  {canCreate && (
                    <CommandItem
                      value={`new:${typed}`}
                      onSelect={() => {
                        toggle(typed);
                        setQuery('');
                      }}
                      className='gap-2'
                    >
                      <FaPlus size={9} className='text-foreground-subtle' />
                      <span className='min-w-0 flex-1 truncate'>{copy.addLabel(typed)}</span>
                    </CommandItem>
                  )}
                  {all.map((label) => (
                    <CommandItem
                      key={label.name}
                      value={label.name}
                      onSelect={() => toggle(label.name)}
                      className='gap-2'
                      data-checked={chosen.has(label.name)}
                    >
                      <span
                        className='size-2.5 shrink-0 rounded-full'
                        style={{ backgroundColor: label.color }}
                      />
                      <span className='min-w-0 flex-1 truncate'>{label.name}</span>
                      {chosen.has(label.name) && <FaCheck size={10} />}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      }
    >
      <div className='flex flex-wrap gap-1.5'>
        {detail.labels.map((label) => (
          <button
            key={label}
            type='button'
            data-tip={copy.remove(label)}
            onClick={() => toggle(label)}
            className='inline-flex items-center gap-1.5 rounded-md bg-secondary px-2 py-0.5 text-xs text-foreground-muted transition-colors hover:bg-secondary-hover'
          >
            <span
              className='size-2 rounded-full'
              style={{ backgroundColor: colorOf(label) ?? 'var(--color-foreground-subtle)' }}
            />
            {label}
          </button>
        ))}
      </div>
    </Section>
  );
}

type MilestoneProps = {
  instanceId: number;
  projectId: number;
  milestone: Milestone | null;
  /** `0` clears it. */
  onChange: (id: number) => void;
};

/** The milestone, for the hosts that have them. */
export function MilestonePicker({ instanceId, projectId, milestone, onChange }: MilestoneProps) {
  const [open, setOpen] = useState(false);
  const { data: all = [] } = useQuery({
    ...milestonesQuery(instanceId, projectId),
    enabled: open
  });
  return (
    <Section
      title={copy.milestone}
      empty={!milestone && copy.noMilestone}
      action={
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger aria-label={copy.add(copy.milestone)} className={ADD_BUTTON}>
            <FaPlus size={10} />
          </PopoverTrigger>
          <PopoverContent align='end' className='w-64 p-0'>
            <Command>
              <CommandList>
                <CommandGroup>
                  <CommandItem
                    value='__none'
                    onSelect={() => {
                      onChange(0);
                      setOpen(false);
                    }}
                  >
                    {COPY.mr.clearMilestone}
                  </CommandItem>
                  {all.map((item) => (
                    <CommandItem
                      key={item.id}
                      value={item.title}
                      onSelect={() => {
                        onChange(item.id);
                        setOpen(false);
                      }}
                      className='gap-2'
                      data-checked={milestone?.id === item.id}
                    >
                      <span className='min-w-0 flex-1 truncate'>{item.title}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      }
    >
      <p className='text-[13px]'>{milestone?.title}</p>
    </Section>
  );
}
