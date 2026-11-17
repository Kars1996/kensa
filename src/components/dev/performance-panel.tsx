import { useEffect, useState } from 'react';

import { useQuery } from '@tanstack/react-query';

import { formatBytes } from '@/lib/format';
import { devLogsQuery, networkLogQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const copy = COPY.devToolbar.performance;

const TITLE = 'mb-1.5 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase';

type Frames = { fps: number[]; worst: number };

/** Frame rate per half second for the last 60 samples, and the longest frame in that time. */
function useFrames(): Frames {
  const [frames, setFrames] = useState<Frames>({ fps: [], worst: 0 });
  useEffect(() => {
    let count = 0;
    let last = performance.now();
    let previous = last;
    let worst = 0;
    let raf = 0;
    const tick = (now: number) => {
      count += 1;
      worst = Math.max(worst, now - previous);
      previous = now;
      if (now - last >= 500) {
        const fps = Math.round((count * 1000) / (now - last));
        const longest = worst;
        setFrames((value) => ({ fps: [...value.fps.slice(-59), fps], worst: longest }));
        count = 0;
        worst = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return frames;
}

/** The webview's JS heap, where the engine reports it. */
function useHeap() {
  const [heap, setHeap] = useState<{ used: number; limit: number } | null>(null);
  useEffect(() => {
    const read = () => {
      const memory = (
        performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }
      ).memory;
      if (memory) setHeap({ used: memory.usedJSHeapSize, limit: memory.jsHeapSizeLimit });
    };
    read();
    const timer = setInterval(read, 2000);
    return () => clearInterval(timer);
  }, []);
  return heap;
}

function percentile(sorted: number[], share: number) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
}

function Row({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className='flex gap-3 py-px font-mono text-[11.5px]'>
      <span className='w-28 shrink-0 text-foreground-subtle'>{label}</span>
      <span className={cn('min-w-0 flex-1 truncate', tone)}>{value}</span>
    </div>
  );
}

/** Frame rate, how long the core's commands and requests take, and the webview's memory. */
export function PerformancePanel() {
  const { fps, worst } = useFrames();
  const heap = useHeap();
  const { data: logs = [] } = useQuery(devLogsQuery);
  const { data: requests = [] } = useQuery(networkLogQuery);

  const average = fps.length === 0 ? 0 : Math.round(fps.reduce((a, b) => a + b, 0) / fps.length);
  const lowest = fps.length === 0 ? 0 : Math.min(...fps);
  const peak = Math.max(60, ...fps);

  // Commands grouped by their first two words, so every `git diff` counts together.
  const commands = new Map<string, number[]>();
  for (const entry of logs) {
    const name = entry.command.split(' ').slice(0, 2).join(' ');
    commands.set(name, [...(commands.get(name) ?? []), entry.durationMs ?? 0]);
  }
  const slowest = [...commands.entries()]
    .map(([name, times]) => ({
      name,
      count: times.length,
      average: times.reduce((a, b) => a + b, 0) / times.length,
      max: Math.max(...times)
    }))
    .sort((a, b) => b.max - a.max)
    .slice(0, 8);

  const times = requests.filter((entry) => entry.status > 0).map((entry) => entry.durationMs ?? 0);
  const sorted = [...times].sort((a, b) => a - b);
  const bytes = requests.reduce((sum, entry) => sum + (entry.size ?? 0), 0);
  const slowRequests = [...requests]
    .sort((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0))
    .slice(0, 5);

  return (
    <div className='grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.2fr)] gap-4 overflow-y-auto p-3'>
      <section>
        <p className={TITLE}>{copy.frames}</p>
        <div className='flex h-12 items-end gap-px' aria-hidden>
          {fps.map((value, index) => (
            <span
              key={index}
              className={cn('w-1 rounded-t-sm', value >= 55 ? 'bg-positive/70' : 'bg-negative/80')}
              style={{ height: `${Math.max(4, (value / peak) * 100)}%` }}
            />
          ))}
        </div>
        <div className='mt-2'>
          <Row label={copy.now} value={`${fps.at(-1) ?? 0} fps`} />
          <Row label={copy.average} value={`${average} fps`} />
          <Row
            label={copy.lowest}
            value={`${lowest} fps`}
            tone={lowest < 30 ? 'text-negative' : undefined}
          />
          <Row
            label={copy.longestFrame}
            value={`${Math.round(worst)} ms`}
            tone={worst > 50 ? 'text-warning' : undefined}
          />
          <Row
            label={copy.heap}
            value={heap ? `${formatBytes(heap.used)} of ${formatBytes(heap.limit)}` : copy.noHeap}
          />
        </div>
      </section>
      <section className='min-w-0'>
        <p className={TITLE}>{copy.commands}</p>
        {slowest.length === 0 ? (
          <p className='text-xs text-foreground-subtle'>{COPY.devToolbar.empty.logs}</p>
        ) : (
          <div className='font-mono text-[11.5px] leading-[20px]'>
            <div className='flex gap-2.5 text-foreground-subtle'>
              <span className='flex-1'>{copy.command}</span>
              <span className='w-8 text-right'>{copy.count}</span>
              <span className='w-14 text-right'>{copy.avg}</span>
              <span className='w-14 text-right'>{copy.max}</span>
            </div>
            {slowest.map((row) => (
              <div key={row.name} className='flex gap-2.5'>
                <span className='min-w-0 flex-1 truncate'>{row.name}</span>
                <span className='w-8 text-right text-foreground-subtle'>{row.count}</span>
                <span className='w-14 text-right'>{Math.round(row.average)} ms</span>
                <span className={cn('w-14 text-right', row.max > 500 && 'text-warning')}>
                  {Math.round(row.max)} ms
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className='min-w-0'>
        <p className={TITLE}>{copy.requests}</p>
        <Row label={copy.total} value={`${requests.length} · ${formatBytes(bytes)}`} />
        <Row label={copy.median} value={`${Math.round(percentile(sorted, 0.5))} ms`} />
        <Row label={copy.p95} value={`${Math.round(percentile(sorted, 0.95))} ms`} />
        <div className='mt-2 font-mono text-[11.5px] leading-[20px]'>
          {slowRequests.map((entry) => (
            <div key={entry.id} className='flex gap-2.5'>
              <span className='w-14 shrink-0 text-right'>
                {Math.round(entry.durationMs ?? 0)} ms
              </span>
              <span className='min-w-0 flex-1 truncate text-foreground-muted' data-tip={entry.url}>
                {entry.method} /{entry.path}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
