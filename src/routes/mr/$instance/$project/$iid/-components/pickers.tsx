import { useState, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaCheckCircle, FaPlus, FaRedo, FaTimes } from 'react-icons/fa';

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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useDebounced } from '@/hooks/use-debounced';
import type { Milestone, Person } from '@/lib/ipc';
import { labelsQuery, membersQuery, milestonesQuery } from '@/lib/queries';

import { COPY } from '@/constants';

const copy = COPY.mr;

function SectionTitle({ children, action }: { children: string; action: ReactNode }) {
  return (
    <div className='mb-1.5 flex items-center'>
      <h3 className='flex-1 text-xs font-medium text-foreground-subtle'>{children}</h3>
      {action}
    </div>
  );
}

const ADD_BUTTON =
  'grid size-5 place-items-center rounded text-foreground-subtle transition-colors outline-none hover:bg-surface-3 hover:text-foreground';

type PeopleProps = {
  title: string;
  instanceId: number;
  projectId: number;
  people: Person[];
  /** Usernames that approved. They get a tick beside the name. */
  approvedBy?: string[];
  /** Set on the reviewers list. Each person then gets a button to ask them to look again. */
  onRerequest?: (person: Person) => void;
  /** Called with the ids the list should hold after the change. */
  onChange: (ids: number[]) => void;
};

/** Reviewers or assignees. Search the project's members and toggle them. */
export function PeoplePicker({
  title,
  instanceId,
  projectId,
  people,
  approvedBy = [],
  onRerequest,
  onChange
}: PeopleProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const search = useDebounced(query);
  const { data: members = [] } = useQuery({
    ...membersQuery(instanceId, projectId, search),
    enabled: open
  });
  const chosen = new Set(people.map((person) => person.id ?? 0));
  const toggle = (id: number) =>
    onChange(chosen.has(id) ? [...chosen].filter((item) => item !== id) : [...chosen, id]);

  return (
    <div>
      <SectionTitle
        action={
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger aria-label={`${copy.add} ${title}`} className={ADD_BUTTON}>
              <FaPlus size={9} />
            </PopoverTrigger>
            <PopoverContent align='end' className='w-72 p-0'>
              <Command shouldFilter={false}>
                <CommandInput
                  value={query}
                  onValueChange={setQuery}
                  placeholder={copy.searchPeople}
                />
                <CommandList>
                  <CommandEmpty>{copy.noMatches}</CommandEmpty>
                  <CommandGroup>
                    {members.map((member) => (
                      <CommandItem
                        key={member.id}
                        value={String(member.id)}
                        onSelect={() => toggle(member.id)}
                        className='gap-2'
                        data-checked={chosen.has(member.id)}
                      >
                        <Avatar name={member.name} size={20} />
                        <span className='min-w-0 flex-1 truncate'>
                          <Private kind='name'>{member.name}</Private>
                        </span>
                        <span className='text-xs text-foreground-subtle'>
                          <Private kind='name'>@{member.username}</Private>
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        }
      >
        {title}
      </SectionTitle>
      {people.length === 0 ? (
        <p className='text-[13px] text-foreground-subtle'>{copy.none}</p>
      ) : (
        <ul className='flex flex-col gap-1'>
          {people.map((person) => (
            <li key={person.username} className='group/person flex items-center gap-2 text-[13px]'>
              <Avatar name={person.name} instanceId={instanceId} src={person.avatarUrl} size={22} />
              <span className='min-w-0 truncate'>
                <Private kind='name'>{person.name}</Private>
              </span>
              {approvedBy.includes(person.username) && (
                <FaCheckCircle
                  size={12}
                  className='shrink-0 text-positive'
                  data-tip={copy.approvedBadge}
                />
              )}
              <span className='flex-1' />
              {onRerequest && (
                <button
                  type='button'
                  aria-label={copy.rerequest}
                  data-tip={copy.rerequest}
                  onClick={() => onRerequest(person)}
                  className='hidden size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground group-hover/person:grid'
                >
                  <FaRedo size={9} />
                </button>
              )}
              <button
                type='button'
                aria-label={`Remove ${person.name}`}
                onClick={() => toggle(person.id ?? 0)}
                className='hidden size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground group-hover/person:grid'
              >
                <FaTimes size={9} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type LabelsProps = {
  instanceId: number;
  projectId: number;
  labels: string[];
  onChange: (labels: string[]) => void;
};

export function LabelsPicker({ instanceId, projectId, labels, onChange }: LabelsProps) {
  const [open, setOpen] = useState(false);
  const { data: all = [] } = useQuery({ ...labelsQuery(instanceId, projectId), enabled: open });
  const chosen = new Set(labels);
  const toggle = (name: string) =>
    onChange(chosen.has(name) ? labels.filter((label) => label !== name) : [...labels, name]);
  const colorOf = (name: string) => all.find((label) => label.name === name)?.color;

  return (
    <div>
      <SectionTitle
        action={
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger aria-label={`${copy.add} ${copy.labels}`} className={ADD_BUTTON}>
              <FaPlus size={9} />
            </PopoverTrigger>
            <PopoverContent align='end' className='w-72 p-0'>
              <Command>
                <CommandInput placeholder={copy.searchLabels} />
                <CommandList>
                  <CommandEmpty>{copy.noMatches}</CommandEmpty>
                  <CommandGroup>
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
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        }
      >
        {copy.labels}
      </SectionTitle>
      {labels.length === 0 ? (
        <p className='text-[13px] text-foreground-subtle'>{copy.none}</p>
      ) : (
        <div className='flex flex-wrap gap-1.5'>
          {labels.map((label) => (
            <button
              key={label}
              type='button'
              data-tip={`Remove ${label}`}
              onClick={() => toggle(label)}
              className='inline-flex items-center gap-1.5 rounded-md bg-secondary px-2 py-0.5 text-xs text-foreground-muted transition-colors hover:bg-secondary-hover'
            >
              <span
                className='size-2 rounded-full'
                style={{ backgroundColor: colorOf(label) ?? 'var(--subtle-foreground)' }}
              />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type MilestoneProps = {
  instanceId: number;
  projectId: number;
  milestone: Milestone | null;
  /** `0` clears it. */
  onChange: (id: number) => void;
};

export function MilestonePicker({ instanceId, projectId, milestone, onChange }: MilestoneProps) {
  const [open, setOpen] = useState(false);
  const { data: all = [] } = useQuery({
    ...milestonesQuery(instanceId, projectId),
    enabled: open
  });
  return (
    <div>
      <SectionTitle
        action={
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger aria-label={`${copy.add} ${copy.milestone}`} className={ADD_BUTTON}>
              <FaPlus size={9} />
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
                      {copy.clearMilestone}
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
        {copy.milestone}
      </SectionTitle>
      <p className='text-[13px]'>
        {milestone ? milestone.title : <span className='text-foreground-subtle'>{copy.none}</span>}
      </p>
    </div>
  );
}
