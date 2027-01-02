import { useId, type ReactNode } from 'react';

import { motion } from 'motion/react';

import { cn } from '@/lib/utils';

type Option<T extends string> = {
  value: T;
  label: string;
  title?: string;
  /** Small content after the label, such as a count. */
  badge?: ReactNode;
  disabled?: boolean;
};

/**
 * The design's segmented control. The chosen pill slides to the next option, and a press squashes
 * it a little before it settles, the way the switches do. Only transforms move.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className
}: {
  value: T;
  options: Array<Option<T>>;
  onChange: (value: T) => void;
  className?: string;
}) {
  // One shared id per control, so two controls on a page never trade pills.
  const id = useId();
  return (
    <div
      role='radiogroup'
      className={cn(
        'relative inline-flex gap-0.5 rounded-[10px] bg-surface-1 p-[3px] ring-1 ring-line',
        className
      )}
    >
      {options.map((option) => {
        const chosen = value === option.value;
        return (
          <motion.button
            key={option.value}
            type='button'
            role='radio'
            aria-checked={chosen}
            disabled={option.disabled}
            data-tip={option.title}
            onClick={() => onChange(option.value)}
            whileTap={option.disabled ? undefined : { scaleX: 0.94, scaleY: 0.9 }}
            transition={{ type: 'spring', stiffness: 500, damping: 28 }}
            className={cn(
              'relative inline-flex h-[26px] items-center gap-1.5 rounded-[7px] px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors disabled:opacity-40',
              chosen ? 'text-foreground' : 'text-foreground-muted hover:text-foreground'
            )}
          >
            {chosen && (
              <motion.span
                layoutId={`segmented-${id}`}
                transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                className='absolute inset-0 rounded-[7px] bg-secondary shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_6%,transparent),inset_0_1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
              />
            )}
            <span className='relative inline-flex items-center gap-1.5'>
              {option.label}
              {option.badge}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}
