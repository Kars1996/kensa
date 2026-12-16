import type { Confidence, Finding, Severity } from '@/lib/ai-review';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const copy = COPY.mr.review;

const SEVERITY_TONE: Record<Severity, string> = {
  bug: 'bg-negative/15 text-negative',
  risk: 'bg-warning/15 text-warning',
  nit: 'bg-white/8 text-foreground-muted'
};

const CONFIDENCE_TONE: Record<Confidence, string> = {
  checked: 'text-positive',
  likely: 'text-foreground-muted',
  unverified: 'text-warning'
};

/** One finding of an AI review: how bad, how far to trust it, where it is and the code behind it. */
export function FindingBody({ finding }: { finding: Finding }) {
  return (
    <>
      <div className='flex flex-wrap items-center gap-2'>
        <span
          className={cn(
            'rounded px-1.5 py-0.5 text-[11px] font-medium uppercase',
            SEVERITY_TONE[finding.severity]
          )}
        >
          {copy.severity[finding.severity]}
        </span>
        <span className='text-[14px] font-medium'>{finding.title}</span>
        <span className='flex-1' />
        <span className={cn('text-xs', CONFIDENCE_TONE[finding.confidence])}>
          {copy.confidence[finding.confidence]}
        </span>
      </div>
      <p className='font-mono text-xs text-foreground-subtle'>
        {finding.file}:{finding.line}
      </p>
      <p className='text-[13.5px] leading-5 text-foreground-muted'>{finding.detail}</p>
      <pre className='overflow-x-auto rounded-lg bg-black/25 px-3 py-2 font-mono text-xs leading-5 text-foreground-muted'>
        {finding.evidence}
      </pre>
      {finding.suggestion && (
        <pre className='overflow-x-auto rounded-lg bg-positive/8 px-3 py-2 font-mono text-xs leading-5 text-foreground'>
          {finding.suggestion}
        </pre>
      )}
    </>
  );
}
