'use client';

import type { ReactNode } from 'react';

import { Select as SelectPrimitive } from '@base-ui/react/select';
import { FaCheck, FaChevronDown } from 'react-icons/fa';

import { pickerClass } from '@/components/global/picker-pill';
import { cn } from '@/lib/utils';

export type SelectOption<T extends string | number> = {
  value: T;
  label: string;
  /** Shown before the label in the list and in the trigger. */
  icon?: ReactNode;
  /** A second line in the list. */
  description?: string;
};

type Props<T extends string | number> = {
  value: T;
  onValueChange: (value: T) => void;
  options: Array<SelectOption<T>>;
  className?: string;
  /** The width of the list. It follows the button when not given. */
  popupClassName?: string;
  disabled?: boolean;
  /** Names the control for screen readers. It is also the visible name when `label` is set. */
  'aria-label'?: string;
  /** Show "Label: choice" in the trigger. Use it where nothing next to the control names it. */
  label?: string;
  /** A leading icon for the trigger, when the options have none of their own. */
  icon?: ReactNode;
  /** Shown when no option matches the value, so an unset field names what it sets. */
  placeholder?: string;
  size?: 'sm' | 'md' | 'lg';
};

/**
 * A dropdown that looks like the rest of the app. It is the Base UI select, so it has the same
 * keyboard handling and typeahead as the system one. Every one has an `aria-label`. Where nothing
 * beside it says what it sets, pass `label` and the trigger reads "Label: choice".
 */
export function SelectField<T extends string | number>({
  value,
  onValueChange,
  options,
  className,
  popupClassName,
  disabled,
  'aria-label': ariaLabel,
  label,
  icon,
  placeholder,
  size = 'md'
}: Props<T>) {
  const chosen = options.find((option) => option.value === value);
  const lead = chosen?.icon ?? icon;
  return (
    <SelectPrimitive.Root
      value={value}
      onValueChange={(next) => next !== null && onValueChange(next as T)}
      items={options}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        aria-label={ariaLabel ?? label ?? placeholder}
        data-slot='select-trigger'
        className={pickerClass(size, cn('justify-between', className))}
      >
        <span className='flex min-w-0 items-center gap-1.5'>
          {lead && (
            <span className='grid shrink-0 place-items-center text-foreground-subtle'>{lead}</span>
          )}
          {label && chosen && <span className='shrink-0 text-foreground-subtle'>{label}:</span>}
          <SelectPrimitive.Value
            placeholder={<span className='text-foreground-subtle'>{placeholder ?? label}</span>}
            className={cn('truncate', !chosen && 'text-foreground-subtle')}
          />
        </span>
        <SelectPrimitive.Icon className='shrink-0 text-foreground-subtle'>
          <FaChevronDown size={8} />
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
              'surface-popup min-w-[var(--anchor-width)] origin-[var(--transform-origin)] rounded-xl p-1 outline-none',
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
                  className='relative flex cursor-default items-center gap-2 rounded-lg py-1.5 pr-8 pl-2.5 text-[13px] outline-none select-none data-highlighted:bg-surface-2 data-disabled:opacity-50'
                >
                  {option.icon && (
                    <span className='grid shrink-0 place-items-center text-foreground-subtle'>
                      {option.icon}
                    </span>
                  )}
                  <span className='min-w-0 flex-1'>
                    <SelectPrimitive.ItemText className='block truncate'>
                      {option.label}
                    </SelectPrimitive.ItemText>
                    {option.description && (
                      <span className='block truncate text-xs text-foreground-subtle'>
                        {option.description}
                      </span>
                    )}
                  </span>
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
