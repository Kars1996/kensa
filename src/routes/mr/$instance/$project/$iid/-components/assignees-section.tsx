import { useState } from 'react';

import { FaPlus, FaTimes } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { Private } from '@/components/global/private';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useReviewPeople } from '@/hooks/use-review-people';

import { COPY } from '@/constants';

import { ADD_BUTTON, ICON_BUTTON, type PanelProps, Section, asPickable } from './picker-section';
import { PersonSearch } from './person-search';

const copy = COPY.mr.people;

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
