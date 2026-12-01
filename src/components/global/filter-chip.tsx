import { useState } from 'react';

import { FaPlus } from 'react-icons/fa';

import { pickerClass } from '@/components/global/picker-pill';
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

/** A filter that is on or off, drawn like a `FilterChip`. */
export function FilterToggle({
  label,
  active,
  onToggle
}: {
  label: string;
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type='button'
      aria-pressed={active}
      onClick={onToggle}
      className={pickerClass('md', cn('gap-2', active && 'text-foreground ring-selected-line'))}
    >
      <FaPlus size={10} className='text-foreground-subtle' />
      {label}
    </button>
  );
}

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
        className={pickerClass('md', cn('gap-2', selected.length > 0 && 'text-foreground'))}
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
