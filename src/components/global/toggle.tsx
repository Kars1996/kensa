import { cn } from '@/lib/utils';

type Props = { checked: boolean; onChange: (checked: boolean) => void; label: string };

/** The design's switch. It changes `background-color` and `transform` only. */
export function Toggle({ checked, onChange, label }: Props) {
  return (
    <button
      type='button'
      role='switch'
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-5 w-9 shrink-0 rounded-full transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
        checked ? 'bg-positive' : 'bg-secondary'
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform duration-150',
          checked && 'translate-x-4'
        )}
      />
    </button>
  );
}
