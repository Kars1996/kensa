import { useHotkeys } from 'react-hotkeys-hook';

import { Checkbox } from '@/components/global/checkbox';
import { MiddleClip } from '@/components/global/middle-clip';
import { RichTooltip, TipKeys } from '@/components/ui/tooltip';
import { useCountTween } from '@/hooks/use-count-tween';
import { useSetting } from '@/hooks/use-setting';
import type { StatKind } from '@/lib/flags';
import { useShortcuts } from '@/lib/shortcuts';
import {
  isInStatView,
  nextStatView,
  setStatView,
  statViewOrder,
  useStatView
} from '@/lib/stat-view';
import type { StatView } from '@/lib/stat-view';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { usePatchSummary } from './overview-panels';

type Ids = { instanceId: number; projectId: number; iid: number; headSha: string };
type Summary = NonNullable<ReturnType<typeof usePatchSummary>>;

const copy = COPY.stat;

const KINDS: StatKind[] = ['changes', 'tests', 'dependencies', 'generated', 'binaries'];

/** The lines a view counts. */
function linesOf(summary: Summary, view: StatView) {
  if (view === 'total') return { added: summary.added, removed: summary.removed };
  const kind = view === 'tests' ? summary.byKind.tests : summary.byKind.changes;
  return { added: kind.added, removed: kind.removed };
}

/** A number that counts to its value in a box as wide as its widest value, so nothing moves. */
function Count({
  value,
  widest,
  sign,
  className
}: {
  value: number;
  widest: number;
  sign: string;
  className?: string;
}) {
  const shown = useCountTween(value);
  return (
    <span className={cn('inline-grid tabular-nums', className)}>
      <span aria-hidden className='invisible col-start-1 row-start-1 text-right'>
        {sign}
        {widest}
      </span>
      <span className='col-start-1 row-start-1 text-right'>
        {sign}
        {shown}
      </span>
    </span>
  );
}

/** One row of the table: the kind, its files, its lines, and a bar of added against removed. */
function Row({
  label,
  files,
  added,
  removed,
  scale,
  active,
  strong
}: {
  label: string;
  files: number;
  added: number;
  removed: number;
  /** The most lines of any row, so every bar uses the same scale. */
  scale: number;
  active: boolean;
  strong?: boolean;
}) {
  const sum = added + removed;
  const width = scale > 0 ? (sum / scale) * 100 : 0;
  return (
    <div className={cn('flex flex-col gap-1', !active && 'opacity-55')}>
      <div className='grid grid-cols-[1fr_auto_4.5rem_4.5rem] items-baseline gap-x-3'>
        <span className={cn('truncate', strong && 'font-medium')}>{label}</span>
        <span className='text-foreground-subtle tabular-nums'>{copy.files(files)}</span>
        <span className='text-right font-mono text-positive tabular-nums'>+{added}</span>
        <span className='text-right font-mono text-negative tabular-nums'>−{removed}</span>
      </div>
      <div className='h-1 overflow-hidden rounded-full bg-foreground/8'>
        <div className='flex h-full' style={{ width: `${width}%` }}>
          <div className='h-full bg-positive' style={{ flexGrow: added }} />
          <div className='h-full bg-negative' style={{ flexGrow: removed }} />
        </div>
      </div>
    </div>
  );
}

type BreakdownProps = {
  summary: Summary;
  view: StatView;
  next: StatView | null;
  keys: string;
  alsoFilter: boolean;
  onAlsoFilter: (value: boolean) => void;
};

/** What the line count is made of: each kind of file, the total, the biggest files and the hint. */
function Breakdown({ summary, view, next, keys, alsoFilter, onAlsoFilter }: BreakdownProps) {
  const rows = KINDS.filter((kind) => summary.byKind[kind].files > 0);
  const scale = Math.max(
    0,
    ...rows.map((kind) => summary.byKind[kind].added + summary.byKind[kind].removed)
  );
  const biggest = summary.items
    .filter((item) => isInStatView(view, item.kind) && item.added + item.removed > 0)
    .sort((a, b) => b.added + b.removed - (a.added + a.removed))
    .slice(0, 3);
  const totalScale = summary.added + summary.removed;
  return (
    <div className='flex w-[340px] max-w-[calc(100vw-32px)] flex-col gap-3 p-3 text-[12.5px]'>
      <div className='flex flex-col gap-2.5'>
        {rows.length === 0 && <p className='text-foreground-muted'>{COPY.mr.noChanges}</p>}
        {rows.map((kind) => (
          <Row
            key={kind}
            label={copy.categories[kind]}
            files={summary.byKind[kind].files}
            added={summary.byKind[kind].added}
            removed={summary.byKind[kind].removed}
            scale={scale}
            active={isInStatView(view, kind)}
          />
        ))}
      </div>
      <div className='h-px bg-foreground/10' />
      <Row
        label={copy.views.total}
        files={summary.files}
        added={summary.added}
        removed={summary.removed}
        scale={totalScale}
        active={view === 'total'}
        strong
      />
      {biggest.length > 0 && (
        <div className='flex flex-col gap-1'>
          <p className='text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
            {copy.biggest}
          </p>
          {biggest.map((item) => (
            <div key={item.path} className='flex items-baseline gap-3 font-mono text-[11.5px]'>
              <MiddleClip text={item.path} className='flex-1 text-foreground-muted' />
              <span className='shrink-0 text-positive tabular-nums'>+{item.added}</span>
              <span className='shrink-0 text-negative tabular-nums'>−{item.removed}</span>
            </div>
          ))}
        </div>
      )}
      <div className='flex flex-col gap-1.5 border-t border-foreground/10 pt-2.5'>
        {next ? (
          <div className='flex items-center justify-between gap-3 text-foreground-muted'>
            <span>{copy.switchTo(copy.views[next])}</span>
            <TipKeys keys={keys} />
          </div>
        ) : (
          <p className='text-foreground-subtle'>{copy.onlyOne}</p>
        )}
        {next && (
          <Checkbox
            checked={alsoFilter}
            onChange={onAlsoFilter}
            label={copy.alsoFilter}
            tip={copy.alsoFilterHint}
            className='text-xs'
          />
        )}
      </div>
    </div>
  );
}

/**
 * The lines added and removed, in the header. A click goes through implementation, total and
 * tests. Hover or focus shows a table of every kind of file. It shares the patch request with
 * the other panels, and the view is remembered for the request until the app closes.
 */
export function PatchTotals(props: Ids) {
  const summary = usePatchSummary(props);
  const requestKey = `${props.instanceId}:${props.projectId}:${props.iid}`;
  const stored = useStatView(requestKey);
  const [alsoFilter, setAlsoFilter] = useSetting('statFiltersChanges');
  const { keys, label: keysLabel } = useShortcuts();
  const order = statViewOrder({
    tests: (summary?.byKind.tests.files ?? 0) > 0,
    other: summary
      ? summary.byKind.dependencies.files +
          summary.byKind.generated.files +
          summary.byKind.binaries.files >
        0
      : false
  });
  const view = order.includes(stored) ? stored : 'implementation';
  const next = order.length > 1 ? nextStatView(view, order) : null;
  useHotkeys(
    keys('cycleLineCount'),
    () => next && setStatView(requestKey, next),
    { enabled: next !== null },
    [next, requestKey]
  );
  if (!summary) return null;
  const shown = linesOf(summary, view);
  // The widest number each column ever shows, so a click does not move the text beside it.
  const widest = order.reduce(
    (most, name) => {
      const lines = linesOf(summary, name);
      return {
        added: Math.max(most.added, lines.added),
        removed: Math.max(most.removed, lines.removed)
      };
    },
    { added: 0, removed: 0 }
  );
  const labels = order.map((name) => copy.views[name]);
  const className = cn(
    'inline-flex h-[24px] shrink-0 items-center gap-2 rounded-[7px] px-2 font-mono text-[12.5px] outline-none',
    next
      ? 'cursor-pointer transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring/60'
      : 'cursor-default'
  );
  const pill = (
    <button
      type='button'
      aria-label={copy.aria(copy.views[view], shown.added, shown.removed)}
      onClick={() => next && setStatView(requestKey, next)}
      className={className}
    >
      <span aria-hidden className='inline-grid font-sans text-xs text-foreground-subtle'>
        {labels.map((text) => (
          <span
            key={text}
            className={cn('col-start-1 row-start-1', text !== copy.views[view] && 'invisible')}
          >
            {text}
          </span>
        ))}
      </span>
      <span className='inline-flex gap-1.5'>
        <Count value={shown.added} widest={widest.added} sign='+' className='text-positive' />
        <Count value={shown.removed} widest={widest.removed} sign='−' className='text-negative' />
      </span>
    </button>
  );
  return (
    <RichTooltip trigger={pill} align='start' side='bottom'>
      <Breakdown
        summary={summary}
        view={view}
        next={next}
        keys={keysLabel('cycleLineCount')}
        alsoFilter={alsoFilter}
        onAlsoFilter={setAlsoFilter}
      />
    </RichTooltip>
  );
}
