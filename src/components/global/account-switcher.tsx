import { useState } from 'react';

import { FaCheck, FaChevronDown, FaLayerGroup } from 'react-icons/fa';

import { Private } from '@/components/global/private';
import { ProviderIcon } from '@/components/global/provider-icon';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useFocus } from '@/hooks/use-focus';
import { hostOf, hostTitle } from '@/lib/hosts';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const copy = COPY.focus;

const nameOf = hostTitle;

/**
 * Pick which account the lists show: all of them together, or one on its own. It only appears with
 * two or more accounts connected.
 */
export function AccountSwitcher() {
  const { focus, current, instances, setFocus } = useFocus();
  const [open, setOpen] = useState(false);
  if (instances.length < 2) return null;
  const choose = (id: number) => {
    setFocus(id);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          'flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors outline-none hover:bg-surface-1',
          current && 'bg-surface-1 ring-1 ring-line'
        )}
      >
        {current ? (
          <ProviderIcon kind={hostOf(current).kind} size={16} />
        ) : (
          <FaLayerGroup size={13} className='text-foreground-subtle' />
        )}
        <span className='min-w-0 flex-1 truncate font-medium'>
          {current ? <Private kind='path'>{nameOf(current)}</Private> : copy.all}
        </span>
        <FaChevronDown size={9} className='text-foreground-subtle' />
      </PopoverTrigger>
      <PopoverContent align='start' sideOffset={6} className='w-[260px] gap-0 rounded-xl p-1.5'>
        <p className='px-2.5 pt-1.5 pb-2 text-xs leading-4 text-foreground-subtle'>{copy.hint}</p>
        <button
          type='button'
          onClick={() => choose(0)}
          className='flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] transition-colors hover:bg-surface-2'
        >
          <FaLayerGroup size={13} className='text-foreground-subtle' />
          <span className='flex-1'>{copy.all}</span>
          {focus === 0 && <FaCheck size={11} className='text-positive' />}
        </button>
        {instances.map((instance) => (
          <button
            key={instance.id}
            type='button'
            onClick={() => choose(instance.id)}
            className='flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] transition-colors hover:bg-surface-2'
          >
            <ProviderIcon kind={hostOf(instance).kind} size={16} />
            <span className='min-w-0 flex-1'>
              <span className='block truncate'>
                <Private kind='path'>{nameOf(instance)}</Private>
              </span>
              <span className='block truncate text-xs text-foreground-subtle'>
                <Private kind='name'>@{instance.username}</Private>
              </span>
            </span>
            {focus === instance.id && <FaCheck size={11} className='text-positive' />}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
