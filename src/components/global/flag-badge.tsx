import { cn } from '@/lib/utils';

import type { FlagSeverity } from '@/constants/flags';

const TONE: Record<FlagSeverity, string> = {
  review: 'bg-warning/14 text-warning',
  block: 'bg-negative/14 text-negative',
  'heads-up': 'bg-info/14 text-info'
};

/** The name of a rule that matched, in the colour of its severity. */
export function FlagBadge({
  name,
  severity,
  tip
}: {
  name: string;
  severity: FlagSeverity;
  tip?: string;
}) {
  return (
    <span
      data-tip={tip}
      className={cn(
        'inline-flex w-fit shrink-0 items-center justify-self-start rounded-md px-1.5 py-px text-[11px] whitespace-nowrap',
        TONE[severity]
      )}
    >
      {name}
    </span>
  );
}
