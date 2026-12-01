import { useState } from 'react';

import { FaRegFlag } from 'react-icons/fa';

import { Button } from '@/components/ui/button';

import { COPY } from '@/constants';
import type { FlagSeverity } from '@/constants/flags';

type Flag = { id: string; name: string; severity: FlagSeverity; detail: string };

const TONE: Record<FlagSeverity, { color: string; label: string }> = {
  review: { color: 'var(--flag)', label: COPY.mr.overview.severity.review },
  block: { color: 'var(--destructive)', label: COPY.mr.overview.severity.block },
  'heads-up': { color: 'var(--warning)', label: COPY.mr.overview.severity['heads-up'] }
};

/** The strip under a file's header that says which rules the file tripped. Dismiss hides it for now. */
export function FlagBanner({ flags }: { flags: Flag[] | undefined }) {
  const [dismissed, setDismissed] = useState(false);
  if (!flags || flags.length === 0 || dismissed) return null;
  return (
    <div className='flex flex-col'>
      {flags.map((flag, index) => {
        const { color, label } = TONE[flag.severity];
        return (
          <div
            key={flag.id}
            style={{
              background: `linear-gradient(90deg, ${color}14, transparent 60%)`,
              boxShadow: `inset 2px 0 0 ${color}, inset 0 -1px 0 rgba(255,255,255,.06)`
            }}
            className='flex h-10 items-center gap-2.5 pr-2 pl-4 text-[13px]'
          >
            <span style={{ color }} className='grid'>
              <FaRegFlag size={13} />
            </span>
            <span style={{ color }} className='font-semibold whitespace-nowrap'>
              {label}
            </span>
            <span className='font-medium whitespace-nowrap'>{flag.name}</span>
            <span className='min-w-0 flex-1 truncate font-mono text-xs text-foreground-muted'>
              {flag.detail}
            </span>
            {index === 0 && (
              <Button
                variant='ghost'
                size='sm'
                className='h-[26px]'
                onClick={() => setDismissed(true)}
              >
                {COPY.mr.dismiss}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
