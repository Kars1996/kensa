import type { ReactNode } from 'react';

import { useNavigate } from '@tanstack/react-router';

import { useIssueMention } from '@/lib/issues-queries/detail';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const copy = COPY.issues.mention;

const CHIP =
  'rounded bg-secondary px-1 py-0.5 font-mono text-[12.5px] text-info transition-colors hover:bg-surface-3';
const PLAIN = 'underline decoration-dotted underline-offset-4';

/**
 * A `#123` in a text. A work item the caches already hold is a chip that opens it. Any other number
 * stays plain text with a dotted underline, since it may not be a work item at all. A click on it
 * asks the host once. It turns into the chip when the work item exists, and says so when not.
 * Nothing is asked while the text is drawn.
 */
export function IssueMention({
  instanceId,
  id,
  children
}: {
  instanceId: number;
  id: number;
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  const { issue, checking, missing, check } = useIssueMention(instanceId, id);
  const label = children ?? `#${id}`;
  if (issue) {
    return (
      <button
        type='button'
        aria-label={copy.open(id)}
        data-tip={issue.title}
        data-tab-path={`/issues/${instanceId}/${id}`}
        data-tab-title={issue.title}
        data-tab-link
        onClick={() =>
          void navigate({
            to: '/issues/$instance/$id',
            params: { instance: String(instanceId), id: String(id) }
          })
        }
        className={CHIP}
      >
        {label}
      </button>
    );
  }
  if (missing) {
    return (
      <span
        data-tip={copy.notFound(id)}
        className={cn(PLAIN, 'cursor-help text-foreground-subtle')}
      >
        {label}
      </span>
    );
  }
  return (
    <button
      type='button'
      disabled={checking}
      data-tip={checking ? copy.checking : copy.check}
      onClick={check}
      className={cn(PLAIN, 'cursor-pointer text-foreground-muted hover:text-foreground')}
    >
      {label}
    </button>
  );
}
