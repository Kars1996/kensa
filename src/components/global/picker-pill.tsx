import { forwardRef, type ComponentProps, type ReactNode } from 'react';

import { FaChevronDown } from 'react-icons/fa';

import { cn } from '@/lib/utils';

type Size = 'sm' | 'md' | 'lg';

const HEIGHT: Record<Size, string> = {
  sm: 'h-7 text-xs',
  md: 'h-8 text-[13px]',
  lg: 'h-9 text-[13.5px]'
};

/**
 * The classes of every picker trigger: a filter, a status, an assignee, a select. One height
 * (28, 32 or 36), one radius, one hairline, one focus ring. `SelectField` uses them too, so a
 * trigger looks the same whatever opens from it.
 */
export function pickerClass(size: Size = 'md', className?: string) {
  return cn(
    'surface-control inline-flex min-w-0 shrink-0 items-center gap-1.5 rounded-lg px-2.5 outline-none select-none',
    'focus-visible:ring-2 focus-visible:ring-ring/60 data-popup-open:text-foreground data-popup-open:ring-line-strong disabled:pointer-events-none disabled:opacity-50',
    HEIGHT[size],
    className
  );
}

type Props = Omit<ComponentProps<'button'>, 'value'> & {
  /** What this picker sets, such as "Status" or "Assignee". It names the control. */
  label: string;
  /** The current choice. Empty or `null` shows the label as a placeholder in a quieter colour. */
  value?: ReactNode;
  /** Leading icon, 12 px. A real property always has one, so pills line up at a glance. */
  icon?: ReactNode;
  /** `value` shows the choice alone (Linear). `labelled` shows "Label: choice", for settings. */
  display?: 'value' | 'labelled';
  /** A chevron says "this opens a list". Leave it off for a button that only toggles. */
  chevron?: boolean;
  size?: Size;
};

/**
 * A compact trigger with an icon and a visible name, for popovers, menus and toggles. It never
 * shows a bare value with no hint of what it sets: unset, it shows the property name; set, the
 * icon and `aria-label` keep the meaning.
 */
export const PickerPill = forwardRef<HTMLButtonElement, Props>(function PickerPill(
  { label, value, icon, display = 'value', chevron = true, size = 'md', className, ...props },
  ref
) {
  const unset = value === null || value === undefined || value === '';
  return (
    <button
      ref={ref}
      type='button'
      aria-label={unset ? label : `${label}: ${typeof value === 'string' ? value : ''}`.trim()}
      className={pickerClass(size, className)}
      {...props}
    >
      {icon && (
        <span className='grid shrink-0 place-items-center text-foreground-subtle'>{icon}</span>
      )}
      {display === 'labelled' && !unset && (
        <span className='shrink-0 text-foreground-subtle'>{label}:</span>
      )}
      <span
        className={cn('min-w-0 truncate', unset ? 'text-foreground-subtle' : 'text-foreground')}
      >
        {unset ? label : value}
      </span>
      {chevron && <FaChevronDown size={8} className='shrink-0 text-foreground-subtle' />}
    </button>
  );
});
