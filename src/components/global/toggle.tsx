import { cn } from '@/lib/utils';

type Props = { checked: boolean; onChange: (checked: boolean) => void; label: string };

/**
 * The design's switch. Pressing it squashes the pill a little and stretches the knob toward the
 * side it is about to move to, then it springs across on release. Only `transform`, `width` and
 * `background-color` change.
 */
export function Toggle({ checked, onChange, label }: Props) {
  return (
    <button
      type='button'
      role='switch'
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'group/toggle relative h-5 w-9 shrink-0 rounded-full outline-none',
        'transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
        'focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        'active:scale-x-[0.94] active:scale-y-[0.88]',
        checked ? 'bg-positive' : 'bg-secondary'
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow',
          'transition-[transform,width] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
          // Pressed: the knob grows toward the far side. On, it keeps its right edge in place.
          'group-active/toggle:w-[22px]',
          checked ? 'translate-x-4 group-active/toggle:translate-x-2.5' : 'translate-x-0'
        )}
      />
    </button>
  );
}
