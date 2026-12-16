import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaCheck, FaPlus } from 'react-icons/fa';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useReviewPeople } from '@/hooks/use-review-people';
import { prLabelsQuery } from '@/lib/pr-queries';

import { COPY } from '@/constants';

import { ADD_BUTTON, type PanelProps, Section } from './picker-section';

const copy = COPY.mr.people;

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
