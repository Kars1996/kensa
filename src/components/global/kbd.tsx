import { cn } from '@/lib/utils';

const TONES = {
  /** On the page: a quiet chip. */
  default: 'bg-surface-3 text-foreground-muted',
  /** On a filled button: a darker chip in the button's own text colour. */
  inverse: 'bg-black/15',
  /** On a raised surface: a light chip. */
  soft: 'bg-white/8 text-foreground-muted'
} as const;

type Props = React.ComponentProps<'kbd'> & { tone?: keyof typeof TONES };

/** A key cap, such as `Ctrl K`. */
export function Kbd({ tone = 'default', className, ...props }: Props) {
  return (
    <kbd className={cn('rounded px-1 font-sans text-[11px]', TONES[tone], className)} {...props} />
  );
}
