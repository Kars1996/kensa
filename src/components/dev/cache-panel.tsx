import { useQuery, useQueryClient } from '@tanstack/react-query';

import { formatAge, formatBytes } from '@/lib/format';
import { commands } from '@/lib/ipc';
import { cacheSizeQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';

import { CACHE_CAP_BYTES, COPY } from '@/constants';

const copy = COPY.devToolbar.cache;

const KINDS: Record<string, string> = {
  mr: copy.kinds.mr,
  range: copy.kinds.range,
  file: copy.kinds.file,
  asset: copy.kinds.asset,
  commit: copy.kinds.commit
};

const TITLE = 'mb-1.5 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase';

/** The in-memory query cache, grouped by the first part of each key, with a rough size. */
function useMemoryGroups() {
  const queryClient = useQueryClient();
  const groups = new Map<string, { queries: number; bytes: number; observers: number }>();
  for (const query of queryClient.getQueryCache().getAll()) {
    const name = String(query.queryKey[0]);
    const group = groups.get(name) ?? { queries: 0, bytes: 0, observers: 0 };
    group.queries += 1;
    group.observers += query.getObserversCount();
    // A rough size: the length of the data as text. Good enough to see what is big.
    try {
      group.bytes += JSON.stringify(query.state.data ?? null).length;
    } catch {
      /* data that cannot be turned to text counts as nothing */
    }
    groups.set(name, group);
  }
  return [...groups.entries()].sort((a, b) => b[1].bytes - a[1].bytes);
}

function Bar({ share, tone = 'bg-info' }: { share: number; tone?: string }) {
  return (
    <div className='h-1 w-full overflow-hidden rounded-full bg-secondary'>
      <div
        className={cn('h-full origin-left rounded-full', tone)}
        style={{ transform: `scaleX(${Math.max(0.01, Math.min(1, share))})` }}
      />
    </div>
  );
}

/** What is cached on disk by kind, the biggest rows, and what the page holds in memory. */
export function CachePanel() {
  const queryClient = useQueryClient();
  const { data: sizeData } = useQuery(cacheSizeQuery);
  const size = sizeData ?? 0;
  const { data: breakdown } = useQuery({
    queryKey: ['cache-breakdown', size],
    queryFn: () => commands.getCacheBreakdown(),
    staleTime: 5000
  });
  const memory = useMemoryGroups();
  const memoryTotal = memory.reduce((sum, [, group]) => sum + group.bytes, 0);
  const clear = () =>
    void commands.clearCache().then(() => {
      queryClient.removeQueries({ queryKey: ['repo'] });
      return queryClient.invalidateQueries({ queryKey: queryKeys.cacheSize });
    });
  const groups = breakdown?.groups ?? [];
  const largest = breakdown?.largest ?? [];
  const entries = groups.reduce((sum, group) => sum + (group.entries ?? 0), 0);

  return (
    <div className='grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)] gap-4 overflow-y-auto p-3'>
      <section>
        <p className={TITLE}>{copy.disk}</p>
        <p className='font-mono text-[12px]'>
          {formatBytes(size)}{' '}
          <span className='text-foreground-subtle'>
            {copy.of} {formatBytes(CACHE_CAP_BYTES)} · {entries} {copy.entries}
          </span>
        </p>
        <div className='my-2'>
          <Bar share={size / CACHE_CAP_BYTES} />
        </div>
        <div className='flex flex-col gap-2'>
          {groups.map((group) => (
            <div key={group.kind}>
              <div className='flex items-baseline gap-2 font-mono text-[11.5px]'>
                <span className='flex-1 truncate'>{KINDS[group.kind] ?? group.kind}</span>
                <span className='text-foreground-subtle'>{group.entries}</span>
                <span className='w-16 text-right'>{formatBytes(group.bytes ?? 0)}</span>
              </div>
              <Bar share={size === 0 ? 0 : (group.bytes ?? 0) / size} tone='bg-info/70' />
            </div>
          ))}
        </div>
        {breakdown?.oldest != null && (
          <p className='mt-2 text-[11px] text-foreground-subtle'>
            {copy.oldest} {formatAge(breakdown.oldest)}
          </p>
        )}
        <button
          type='button'
          disabled={size === 0}
          onClick={clear}
          className='mt-3 h-6.5 rounded-md bg-secondary px-2.5 text-[12px] transition-colors hover:bg-secondary-hover disabled:opacity-50'
        >
          {COPY.settings.general.clearCache}
        </button>
      </section>
      <section className='min-w-0'>
        <p className={TITLE}>{copy.largest}</p>
        {largest.length === 0 ? (
          <p className='text-xs text-foreground-subtle'>{COPY.devToolbar.empty.cache}</p>
        ) : (
          <div className='font-mono text-[11.5px] leading-[20px]'>
            {largest.map((entry) => (
              <div key={`${entry.owner}:${entry.key}`} className='flex gap-2.5'>
                <span className='w-14 shrink-0 text-right'>{formatBytes(entry.bytes ?? 0)}</span>
                <span
                  className='min-w-0 flex-1 truncate text-foreground-muted'
                  data-tip={entry.key}
                >
                  {entry.key}
                </span>
                <span className='w-8 shrink-0 text-right text-foreground-subtle'>
                  {formatAge(entry.createdAt ?? 0)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
      <section>
        <p className={TITLE}>{copy.memory}</p>
        <p className='font-mono text-[12px]'>
          ~{formatBytes(memoryTotal)}{' '}
          <span className='text-foreground-subtle'>
            · {memory.reduce((sum, [, group]) => sum + group.queries, 0)} {copy.queries}
          </span>
        </p>
        <div className='mt-2 font-mono text-[11.5px] leading-[20px]'>
          {memory.map(([name, group]) => (
            <div key={name} className='flex gap-2.5'>
              <span className='min-w-0 flex-1 truncate'>{name}</span>
              <span className='w-8 text-right text-foreground-subtle'>{group.queries}</span>
              <span className='w-14 text-right'>{formatBytes(group.bytes ?? 0)}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
