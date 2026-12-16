import { useQuery } from '@tanstack/react-query';
import { FaCheck, FaChevronDown } from 'react-icons/fa';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { prLabelsQuery } from '@/lib/pr-queries';
import { cn } from '@/lib/utils';

import { PR_COPY } from '@/constants';

import { PrPillPicker } from './pill-picker';

const copy = PR_COPY.dialog;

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
    <PrPillPicker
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
    </PrPillPicker>
  );
}
