import { useState } from 'react';

import { FaPlus } from 'react-icons/fa';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

type FilterChipProps = {
  label: string;
  options: string[];
  selected: string[];
  onChange: (selected: string[]) => void;
};

/** A filter button like the design's: a plus, the name, and a list to tick. */
export function FilterChip({ label, options, selected, onChange }: FilterChipProps) {
  const [open, setOpen] = useState(false);
  const toggle = (value: string) =>
    onChange(
      selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          'inline-flex h-8 items-center gap-2 rounded-[10px] bg-[#1A1A19] pr-3 pl-2.5 text-[13.5px] text-foreground-muted shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_7%,transparent)] transition-colors outline-none hover:text-foreground',
          selected.length > 0 && 'text-foreground'
        )}
      >
        <FaPlus size={10} className='text-foreground-subtle' />
        {label}
        {selected.length > 0 && (
          <span className='rounded bg-info/15 px-1.5 text-xs text-info tabular-nums'>
            {selected.length}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align='start' className='w-64 p-0'>
        <Command>
          <CommandInput placeholder={`${COPY.inbox.filterBy} ${label.toLowerCase()}…`} />
          <CommandList>
            <CommandEmpty>{COPY.mr.noMatches}</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option}
                  value={option}
                  onSelect={() => toggle(option)}
                  className='gap-2'
                  data-checked={selected.includes(option)}
                >
                  <span className='min-w-0 flex-1 truncate'>{option}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
