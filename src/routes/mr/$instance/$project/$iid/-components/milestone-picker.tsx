import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaPlus } from 'react-icons/fa';

import { Command, CommandGroup, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { type Milestone } from '@/lib/ipc';
import { milestonesQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { ADD_BUTTON, Section } from './picker-section';

const copy = COPY.mr.people;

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
