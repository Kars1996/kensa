import type { ReactNode } from 'react';

import { FaTimes } from 'react-icons/fa';

import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

type Props = {
  count: number;
  onClear: () => void;
  /** The bulk actions. Use `SelectionAction` for each. */
  children: ReactNode;
  className?: string;
};

/**
 * The bar that floats at the bottom of a list while rows are selected: how many, the bulk actions,
 * and a way out. Put it inside a `relative` box. It takes no space, so the list does not move.
 */
export function SelectionBar({ count, onClear, children, className }: Props) {
  if (count === 0) return null;
  return (
    <div className='pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-4'>
      <div
        role='toolbar'
        aria-label={COPY.selection.count(count)}
        className={cn(
          'surface-popup pointer-events-auto flex h-10 items-center gap-1 rounded-xl pr-1.5 pl-3.5',
          className
        )}
      >
        <span className='pr-2 text-[13px] font-medium tabular-nums'>
          {COPY.selection.count(count)}
        </span>
        {children}
        <span className='mx-1 h-4 w-px bg-line' />
        <button
          type='button'
          onClick={onClear}
          aria-label={COPY.selection.clear}
          data-tip={`${COPY.selection.clear} (Esc)`}
          className='grid size-7 place-items-center rounded-lg text-foreground-subtle transition-colors outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60'
        >
          <FaTimes size={11} />
        </button>
      </div>
    </div>
  );
}

/** The look of one bulk action. A popover trigger can wear it too. */
export const SELECTION_ACTION_CLASS =
  'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-foreground-muted transition-colors outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60';

export function SelectionAction({
  label,
  icon,
  onClick,
  destructive
}: {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      className={cn(
        SELECTION_ACTION_CLASS,
        destructive && 'text-negative hover:text-negative'
      )}
    >
      {icon}
      {label}
    </button>
  );
}

/**
 * The checkbox at the start of a row. It shows on hover, and stays while the row is selected.
 * It sits over the row's first cell, so the row does not change size.
 */
export function RowCheckbox({
  checked,
  onToggle,
  className
}: {
  checked: boolean;
  /** Called with the click, so Shift can extend a range from the box too. */
  onToggle: (event: React.MouseEvent) => void;
  className?: string;
}) {
  return (
    <button
      type='button'
      role='checkbox'
      aria-checked={checked}
      aria-label={COPY.selection.selectRow}
      onClick={(event) => {
        event.stopPropagation();
        onToggle(event);
      }}
      className={cn(
        'grid size-4 place-items-center rounded-[5px] outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring/60',
        checked
          ? 'bg-primary text-primary-foreground'
          : 'bg-surface-2 text-transparent ring-1 ring-line-strong hover:ring-foreground-subtle',
        className
      )}
    >
      <svg
        viewBox='0 0 10 10'
        className='size-2.5'
        fill='none'
        stroke='currentColor'
        strokeWidth='1.8'
      >
        <path d='M2 5.2 4.2 7.4 8 2.8' strokeLinecap='round' strokeLinejoin='round' />
      </svg>
    </button>
  );
}
