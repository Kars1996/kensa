import { useEffect, useRef } from 'react';

import { FaCheck, FaMinus, FaTimes } from 'react-icons/fa';

import { parseAnsi } from '@/lib/ansi';
import type { CheckLocation, CheckStep } from '@/lib/bindings.gen';
import type { LiveLine } from '@/lib/git-runs';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

/** Lines drawn at most. The rest stay in the copy. A noisy hook can print tens of thousands. */
const MAX_LINES = 1500;

function Line({ line }: { line: LiveLine }) {
  const spans = parseAnsi(line.text);
  return (
    <div
      className={cn(
        'min-h-[1.25em] break-all whitespace-pre-wrap',
        line.stream === 'err' && 'text-negative'
      )}
    >
      {spans.length === 0
        ? ' '
        : spans.map((span, index) => (
            <span
              key={index}
              style={{ color: span.color }}
              className={cn(
                span.bold && 'font-semibold',
                span.dim && 'opacity-60',
                span.italic && 'italic',
                span.underline && 'underline'
              )}
            >
              {span.text}
            </span>
          ))}
    </div>
  );
}

/** The output, with colours. It follows the end while the user stays at the bottom, and stops when they scroll up. */
export function OutputLog({
  lines,
  version,
  className
}: {
  lines: LiveLine[];
  version: number;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    const element = box.current;
    if (element && pinned.current) element.scrollTop = element.scrollHeight;
  }, [version]);
  const hidden = Math.max(0, lines.length - MAX_LINES);
  const shown = hidden > 0 ? lines.slice(hidden) : lines;
  return (
    <div
      ref={box}
      onScroll={(event) => {
        const element = event.currentTarget;
        pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24;
      }}
      className={cn(
        'min-h-0 overflow-auto rounded-[10px] bg-well px-3 py-2 font-mono text-[12px] leading-[1.5] text-foreground ring-1 ring-line-subtle',
        className
      )}
    >
      {hidden > 0 && (
        <div className='pb-1 text-foreground-subtle'>
          … {hidden.toLocaleString()} earlier lines. Copy output has them all.
        </div>
      )}
      {shown.length === 0 ? (
        <div className='text-foreground-subtle'>{COPY.gitChecks.waiting}</div>
      ) : (
        shown.map((line, index) => <Line key={hidden + index} line={line} />)
      )}
    </div>
  );
}

const STEP_ICON = {
  passed: <FaCheck size={9} className='text-positive' />,
  failed: <FaTimes size={10} className='text-negative' />,
  skipped: <FaMinus size={9} className='text-foreground-subtle' />,
  running: (
    <span className='block size-2.5 animate-spin rounded-full border-2 border-info border-t-transparent' />
  )
} as const;

/** The steps a hook went through, as chips. */
export function StepList({ steps }: { steps: CheckStep[] }) {
  if (steps.length === 0) return null;
  return (
    <div className='flex flex-col gap-1'>
      <span className='text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
        {COPY.gitChecks.steps}
      </span>
      <div className='flex flex-wrap gap-1.5'>
        {steps.slice(0, 40).map((step, index) => (
          <span
            key={`${step.source}:${step.name}:${index}`}
            data-tip={step.detail ?? undefined}
            className={cn(
              'inline-flex max-w-full items-center gap-1.5 rounded-md bg-surface-1 px-2 py-1 text-xs',
              step.status === 'failed' && 'bg-negative/10 text-foreground'
            )}
          >
            <span className='grid size-3 shrink-0 place-items-center'>
              {STEP_ICON[step.status]}
            </span>
            <span className='truncate'>{step.name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** File locations the tools reported, each with a button that opens it in the editor. */
export function LocationList({
  locations,
  onOpen
}: {
  locations: CheckLocation[];
  onOpen: (path: string, line: number | null) => void;
}) {
  if (locations.length === 0) return null;
  return (
    <div className='flex flex-col gap-1'>
      <div className='divide-y divide-line-subtle overflow-hidden rounded-[10px] bg-surface-1 ring-1 ring-line'>
        {locations.slice(0, 12).map((location, index) => (
          <button
            key={`${location.path}:${location.line}:${index}`}
            type='button'
            onClick={() => onOpen(location.path, location.line)}
            data-tip={COPY.gitChecks.openAt}
            className='flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-surface-1'
          >
            <span
              className={cn(
                'size-1.5 shrink-0 translate-y-[-1px] rounded-full',
                location.severity === 'error' ? 'bg-negative' : 'bg-warning'
              )}
            />
            <span className='shrink-0 font-mono text-foreground'>
              {location.path}
              {location.line !== null && `:${location.line}`}
              {location.column !== null && `:${location.column}`}
            </span>
            <span className='min-w-0 flex-1 truncate text-foreground-muted'>
              {location.message}
            </span>
          </button>
        ))}
        {locations.length > 12 && (
          <p className='px-3 py-1.5 text-xs text-foreground-subtle'>+ {locations.length - 12}</p>
        )}
      </div>
    </div>
  );
}
