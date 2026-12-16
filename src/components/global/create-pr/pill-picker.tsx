import { FaCheck } from 'react-icons/fa';

import { PillPicker, type PillPickerProps } from '@/components/global/pill-picker';
import { cn } from '@/lib/utils';

/** The look of a property pill, the same as the one the issue dialog uses. */
export const PILL =
  'inline-flex h-8 items-center gap-2 rounded-[10px] bg-surface-1 px-2.5 text-[13px] text-foreground-muted ring-1 ring-line transition-colors outline-none hover:text-foreground data-popup-open:text-foreground';

export function PrPillPicker({ width = 'w-72', ...props }: Omit<PillPickerProps, 'className'>) {
  return <PillPicker {...props} width={width} className={PILL} />;
}

/** A switch shaped like a pill: it lights up when on. */
export function TogglePill({
  on,
  onChange,
  label,
  hint,
  disabled
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type='button'
      role='switch'
      aria-checked={on}
      disabled={disabled}
      data-tip={hint}
      onClick={() => onChange(!on)}
      className={cn(
        PILL,
        'disabled:opacity-50',
        on && 'bg-accent/15 text-foreground ring-accent/40'
      )}
    >
      <span
        className={cn(
          'grid size-3.5 place-items-center rounded-full ring-1 ring-white/20',
          on && 'bg-accent text-accent-foreground ring-0'
        )}
      >
        {on && <FaCheck size={7} />}
      </span>
      {label}
    </button>
  );
}
