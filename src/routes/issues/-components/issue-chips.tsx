import { Avatar } from '@/components/global/avatar';
import type { IssueLabel, IssuePerson } from '@/lib/bindings.gen';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

/** A label as a small pill: its own colour as a dot, the name in quiet text. */
export function LabelPill({ label, className }: { label: IssueLabel; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full bg-white/6 px-2 text-[11.5px] text-foreground-muted',
        className
      )}
    >
      <span
        className='size-1.5 rounded-full bg-foreground-subtle'
        style={label.color ? { backgroundColor: label.color } : undefined}
      />
      {label.name}
    </span>
  );
}

/** The person on an issue, or an empty dashed circle when nobody is. */
export function PersonAvatar({
  person,
  instanceId,
  size = 20
}: {
  person: IssuePerson | null;
  instanceId: number;
  size?: number;
}) {
  if (!person) {
    return (
      <span
        aria-label={COPY.issues.filters.unassigned}
        data-tip={COPY.issues.filters.unassigned}
        style={{ width: size, height: size }}
        className='shrink-0 rounded-full border border-dashed border-foreground-subtle/70'
      />
    );
  }
  return (
    <span data-tip={person.name} className='shrink-0'>
      <Avatar name={person.name} instanceId={instanceId} src={person.avatarUrl} size={size} />
    </span>
  );
}
