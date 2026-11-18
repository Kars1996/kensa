'use client';

import { Select as SelectPrimitive } from '@base-ui/react/select';
import { FaCheck, FaChevronDown } from 'react-icons/fa';

import { cn } from '@/lib/utils';

export type SelectOption<T extends string | number> = { value: T; label: string };

type Props<T extends string | number> = {
  value: T;
  onValueChange: (value: T) => void;
  options: Array<SelectOption<T>>;
  className?: string;
  /** The width of the list. It follows the button when not given. */
  popupClassName?: string;
  disabled?: boolean;
  'aria-label'?: string;
};

/**
 * A dropdown that looks like the rest of the app. It is the Base UI select, so it has the same
 * keyboard handling and typeahead as the system one.
 */
export function SelectField<T extends string | number>({
  value,
  onValueChange,
  options,
  className,
  popupClassName,
  disabled,
  'aria-label': label
}: Props<T>) {
  return (
    <SelectPrimitive.Root
      value={value}
      onValueChange={(next) => next !== null && onValueChange(next as T)}
      items={options}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        aria-label={label}
        data-slot='select-trigger'
        className={cn(
          'inline-flex h-8 min-w-0 items-center justify-between gap-2 rounded-lg bg-inset px-2.5 text-[13px] text-foreground ring-1 ring-white/8 outline-none transition-colors',
          'hover:ring-white/15 focus-visible:ring-2 focus-visible:ring-ring/60 data-popup-open:ring-white/20 disabled:opacity-50',
          className
        )}
      >
        <SelectPrimitive.Value className='truncate' />
        <SelectPrimitive.Icon className='text-foreground-subtle'>
          <FaChevronDown size={9} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner
          sideOffset={6}
          alignItemWithTrigger={false}
          className='isolate z-[80]'
        >
          <SelectPrimitive.Popup
            data-slot='select-content'
            className={cn(
              'min-w-[var(--anchor-width)] origin-[var(--transform-origin)] rounded-xl bg-popover p-1 text-popover-foreground shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-white)_10%,transparent),0_16px_40px_rgba(0,0,0,0.45)] outline-none',
              'data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
              popupClassName
            )}
          >
            <SelectPrimitive.List className='max-h-64 overflow-y-auto'>
              {options.map((option) => (
                <SelectPrimitive.Item
                  key={option.value}
                  value={option.value}
                  data-slot='select-item'
                  className='relative flex cursor-default items-center gap-2 rounded-lg py-1.5 pr-8 pl-2.5 text-[13px] outline-none select-none data-highlighted:bg-white/8 data-disabled:opacity-50'
                >
                  <SelectPrimitive.ItemText className='truncate'>
                    {option.label}
                  </SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className='absolute right-2.5 text-foreground'>
                    <FaCheck size={10} />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
