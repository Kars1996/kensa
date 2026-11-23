import { cn } from '@/lib/utils';

type Option<T extends string> = { value: T; label: string; title?: string };

/** The design's segmented control: a few options in a pill, one of them chosen. */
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
  return (
    <div
      role='radiogroup'
      className={cn(
        'inline-flex gap-0.5 rounded-[10px] bg-white/4 p-[3px] ring-1 ring-white/7',
        className
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type='button'
          role='radio'
          aria-checked={value === option.value}
          data-tip={option.title}
          onClick={() => onChange(option.value)}
          className={cn(
            'inline-flex h-[26px] items-center rounded-[7px] px-3 text-[12.5px] font-medium text-foreground-muted transition-colors hover:text-foreground',
            value === option.value &&
              'bg-secondary text-foreground shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
