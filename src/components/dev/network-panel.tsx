import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaTimes } from 'react-icons/fa';

import { Private } from '@/components/global/private';
import { useCopied } from '@/hooks/use-copied';
import { formatBytes } from '@/lib/format';
import { type HttpEntry } from '@/lib/ipc';
import { networkLogQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const NETWORK_GRID = 'grid grid-cols-[96px_48px_minmax(0,1fr)_44px_64px_60px_52px] gap-2.5';

function statusTone(entry: HttpEntry) {
  if (entry.status === 0 || entry.status >= 400) return 'text-negative';
  return 'text-positive';
}

function curlFor(entry: HttpEntry) {
  // The token is never in the log. The command reads it from your own environment.
  return `curl -X ${entry.method} -H "PRIVATE-TOKEN: $GITLAB_TOKEN" '${entry.url}'`;
}

const SECTION_TITLE = 'mb-1 eyebrow';

/** A list of headers: the name, then the value. */
function Section({ title, headers }: { title: string; headers: Array<[string, string]> }) {
  return (
    <div>
      <p className={SECTION_TITLE}>{title}</p>
      {headers.length === 0 ? (
        <p className='text-xs text-foreground-subtle'>{COPY.devToolbar.detail.noHeaders}</p>
      ) : (
        <div className='font-mono text-[11.5px] leading-[19px]'>
          {headers.map(([name, value]) => (
            <div key={name} className='flex gap-2.5'>
              <span className='w-[130px] shrink-0 truncate text-foreground-subtle' data-tip={name}>
                {name}
              </span>
              <span className='min-w-0 flex-1 break-all text-foreground'>
                <Private kind='secret'>{value}</Private>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** A request or answer body, as text you can scroll and copy. */
function Body({ title, text }: { title: string; text: string | null | undefined }) {
  if (!text) return null;
  return (
    <div>
      <div className='mb-1 flex items-center'>
        <p className={cn(SECTION_TITLE, 'mb-0 flex-1')}>{title}</p>
        <button
          type='button'
          onClick={() => void navigator.clipboard.writeText(text)}
          className='rounded px-1.5 text-[11px] text-foreground-subtle hover:bg-surface-2 hover:text-foreground'
        >
          {COPY.devToolbar.detail.copy}
        </button>
      </div>
      <pre className='max-h-56 overflow-auto rounded-lg bg-well p-2 font-mono text-[11.5px] leading-[18px] whitespace-pre-wrap text-foreground-muted ring-1 ring-line-subtle'>
        <Private kind='secret'>{text}</Private>
      </pre>
    </div>
  );
}

function Detail({ entry, onClose }: { entry: HttpEntry; onClose: () => void }) {
  const copy = COPY.devToolbar.detail;
  const limited = entry.headers.some(
    ([name, value]) => name === 'ratelimit-remaining' && value === '0'
  );
  return (
    <aside className='flex w-[440px] shrink-0 flex-col gap-3 overflow-y-auto p-3 edge-l'>
      <div className='flex items-center gap-2'>
        <span className={cn('font-mono text-xs', statusTone(entry))}>{entry.status || 'err'}</span>
        <span className='min-w-0 flex-1 truncate font-mono text-xs' data-tip={entry.url}>
          {entry.method} <Private kind='secret'>/{entry.path}</Private>
        </span>
        <button
          type='button'
          aria-label={copy.close}
          onClick={onClose}
          className='grid size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground'
        >
          <FaTimes size={10} />
        </button>
      </div>
      {entry.error && (
        <div className='rounded-lg bg-negative/10 px-2.5 py-2 text-xs leading-[18px] text-negative'>
          {entry.error}
          {limited && ` ${copy.rateLimited}`}
        </div>
      )}
      <Section title={copy.requestHeaders} headers={entry.requestHeaders ?? []} />
      <Body title={copy.requestBody} text={entry.requestBody} />
      <Section title={copy.responseHeaders} headers={entry.headers} />
      <Body title={copy.responseBody} text={entry.responseBody} />
      <div>
        <p className='mb-1 eyebrow'>{copy.timing}</p>
        <div className='h-2 overflow-hidden rounded bg-secondary'>
          <div
            className={cn(
              'h-full origin-left rounded',
              entry.status >= 400 || entry.status === 0 ? 'bg-negative' : 'bg-info'
            )}
            style={{ transform: `scaleX(${Math.min(1, (entry.durationMs ?? 0) / 2000)})` }}
          />
        </div>
        <p className='mt-1 font-mono text-[11px] text-foreground-muted'>
          {Math.round(entry.durationMs ?? 0)} ms · {formatBytes(entry.size ?? 0)}
        </p>
      </div>
      <div className='mt-auto flex gap-1.5'>
        <button
          type='button'
          onClick={() => void navigator.clipboard.writeText(curlFor(entry))}
          className='h-6.5 rounded-md bg-secondary px-2.5 text-[12px] transition-colors hover:bg-secondary-hover'
        >
          {copy.copyCurl}
        </button>
        <button
          type='button'
          onClick={() => void navigator.clipboard.writeText(entry.url)}
          className='h-6.5 rounded-md px-2.5 text-[12px] text-foreground-muted transition-colors hover:bg-surface-2 hover:text-foreground'
        >
          {copy.copyUrl}
        </button>
      </div>
    </aside>
  );
}

/** The chosen requests as text for a person or an assistant: one JSON block with what matters. */
function requestsAsText(entries: HttpEntry[], withBodies: boolean) {
  const clip = (text: string | null) =>
    text === null
      ? null
      : text.length > 3000
        ? `${text.slice(0, 3000)}… (${text.length} chars)`
        : text;
  const rows = entries.map((entry) => ({
    time: new Date(entry.at ?? 0).toISOString(),
    method: entry.method,
    url: entry.url,
    status: entry.status || 'no answer',
    ms: Math.round(entry.durationMs ?? 0),
    bytes: entry.size ?? 0,
    from: entry.from,
    ...(entry.error ? { error: entry.error } : {}),
    ...(withBodies
      ? {
          requestBody: clip(entry.requestBody),
          responseBody: clip(entry.responseBody),
          responseHeaders: Object.fromEntries(entry.headers)
        }
      : {})
  }));
  return `${entries.length} requests from Kensa's network log, oldest first:\n${JSON.stringify(rows, null, 2)}`;
}

export function NetworkTable() {
  const columns = COPY.devToolbar.columns;
  const { data: requests = [] } = useQuery(networkLogQuery);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  // Requests ticked for copying. Ctrl or Cmd click toggles one, Shift click ticks a range.
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  const [copied, copyTo] = useCopied();
  const selected = requests.find((entry) => entry.id === selectedId) ?? null;
  const newestFirst = [...requests].reverse();
  const pick = (id: number, event: React.MouseEvent) => {
    const next = new Set(picked);
    if (event.shiftKey && anchor !== null) {
      const from = newestFirst.findIndex((entry) => entry.id === anchor);
      const to = newestFirst.findIndex((entry) => entry.id === id);
      for (const entry of newestFirst.slice(Math.min(from, to), Math.max(from, to) + 1)) {
        next.add(entry.id);
      }
    } else if (!next.delete(id)) {
      next.add(id);
    }
    setPicked(next);
    setAnchor(id);
  };
  const chosen = requests.filter((entry) => picked.has(entry.id));
  const copy = (withBodies: boolean) => {
    copyTo(requestsAsText(chosen, withBodies));
  };
  const failed = requests.filter((entry) => entry.status === 0 || entry.status >= 400);
  return (
    <div className='flex min-h-0 flex-1'>
      <div className='flex min-w-0 flex-1 flex-col'>
        <div className='flex h-7 shrink-0 items-center gap-1 px-2 text-[11.5px] edge-b'>
          {picked.size === 0 ? (
            <>
              <span className='px-1 text-foreground-subtle'>{COPY.devToolbar.selectHint}</span>
              <button
                type='button'
                onClick={() => setPicked(new Set(requests.map((entry) => entry.id)))}
                className='h-5 rounded px-2 text-foreground-muted hover:bg-surface-2 hover:text-foreground'
              >
                {COPY.devToolbar.selectAll}
              </button>
              {failed.length > 0 && (
                <button
                  type='button'
                  onClick={() => setPicked(new Set(failed.map((entry) => entry.id)))}
                  className='h-5 rounded px-2 text-negative hover:bg-surface-2'
                >
                  {COPY.devToolbar.selectFailed(failed.length)}
                </button>
              )}
            </>
          ) : (
            <>
              <span className='px-1 text-foreground'>{COPY.devToolbar.selected(picked.size)}</span>
              <button
                type='button'
                onClick={() => copy(false)}
                className='h-5 rounded bg-surface-3 px-2 text-foreground hover:bg-surface-3'
              >
                {copied ? COPY.devToolbar.copied : COPY.devToolbar.copySummary}
              </button>
              <button
                type='button'
                onClick={() => copy(true)}
                className='h-5 rounded px-2 text-foreground-muted hover:bg-surface-2 hover:text-foreground'
              >
                {COPY.devToolbar.copyWithBodies}
              </button>
              <button
                type='button'
                onClick={() => setPicked(new Set())}
                className='h-5 rounded px-2 text-foreground-muted hover:bg-surface-2 hover:text-foreground'
              >
                {COPY.devToolbar.clearSelection}
              </button>
            </>
          )}
        </div>
        <div className={cn(NETWORK_GRID, 'h-6.5 shrink-0 items-center px-3 eyebrow edge-b')}>
          <span>{columns.time}</span>
          <span>{columns.method}</span>
          <span>{columns.endpoint}</span>
          <span>{columns.status}</span>
          <span className='text-right'>{columns.duration}</span>
          <span className='text-right'>{columns.size}</span>
          <span>{columns.from}</span>
        </div>
        {requests.length === 0 ? (
          <p className='p-4 text-xs text-foreground-subtle'>{COPY.devToolbar.empty.network}</p>
        ) : (
          <div className='min-h-0 flex-1 overflow-y-auto'>
            {newestFirst.map((entry) => (
              <button
                key={entry.id}
                type='button'
                onClick={(event) =>
                  event.ctrlKey || event.metaKey || event.shiftKey
                    ? pick(entry.id, event)
                    : setSelectedId(entry.id === selectedId ? null : entry.id)
                }
                data-tip={entry.error ?? `${entry.host}${entry.path}`}
                className={cn(
                  NETWORK_GRID,
                  'h-6.5 w-full items-center border-b border-line-subtle px-3 text-left font-mono text-[11.5px] transition-colors hover:bg-surface-1',
                  entry.id === selectedId && 'bg-surface-2',
                  picked.has(entry.id) && 'bg-info/12 shadow-[inset_2px_0_0_var(--color-info)]'
                )}
              >
                <span className='text-foreground-subtle'>{formatClock(entry.at ?? 0)}</span>
                <span className='text-[#9CC3FA]'>{entry.method}</span>
                <span className='min-w-0 truncate text-foreground'>
                  <Private kind='secret'>
                    <span className='text-foreground-subtle'>{entry.host}</span>/{entry.path}
                  </Private>
                </span>
                <span className={statusTone(entry)}>{entry.status || 'err'}</span>
                <span className='text-right text-foreground-muted tabular-nums'>
                  {Math.round(entry.durationMs ?? 0)} ms
                </span>
                <span className='text-right text-foreground-subtle'>
                  {formatBytes(entry.size ?? 0)}
                </span>
                <span className='text-foreground-subtle'>{entry.from}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {selected && <Detail entry={selected} onClose={() => setSelectedId(null)} />}
    </div>
  );
}

export function formatClock(ms: number) {
  const date = new Date(ms);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}
