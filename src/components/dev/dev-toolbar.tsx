import { useEffect, useRef, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { AnimatePresence, motion } from 'motion/react';
import { FaTimes, FaTrash } from 'react-icons/fa';

import { CachePanel } from '@/components/dev/cache-panel';
import { FlagsPanel } from '@/components/dev/flags-panel';
import { PerformancePanel } from '@/components/dev/performance-panel';
import { Private } from '@/components/global/private';
import {
  EMPTY_SYNC,
  INBOX_SYNC_KEY,
  refreshInbox,
  type InboxSyncState
} from '@/hooks/use-inbox-sync';
import { useSetting } from '@/hooks/use-setting';
import { formatAge, formatBytes } from '@/lib/format';
import { commands, type HttpEntry, type LogEntry } from '@/lib/ipc';
import { isMac } from '@/lib/platform';
import { cacheSizeQuery, devLogsQuery, instancesQuery, networkLogQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShell } from '@/lib/shell-context';
import { cn } from '@/lib/utils';
import { setDryRun } from '@/routes/onboarding/-components/dry-run';

import { COPY, DEV_DRAWER_HEIGHT, DEV_TOOLBAR_FOOTER_HEIGHT, SHORTCUTS } from '@/constants';

const TABS = ['network', 'sync', 'cache', 'flags', 'logs', 'performance'] as const;
type Tab = (typeof TABS)[number];

const EASE = [0.22, 1, 0.36, 1] as const;
const NETWORK_GRID = 'grid grid-cols-[96px_48px_minmax(0,1fr)_44px_64px_60px_52px] gap-2.5';

// Placeholder numbers until the Rust core reports real ones.
const STATS = { flags: 0 };

/** Frames per second over a short window, measured on the real UI thread. */
function useFps() {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      frames += 1;
      if (now - last >= 500) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return fps;
}

function statusTone(entry: HttpEntry) {
  if (entry.status === 0 || entry.status >= 400) return 'text-negative';
  return 'text-positive';
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

function curlFor(entry: HttpEntry) {
  // The token is never in the log. The command reads it from your own environment.
  return `curl -X ${entry.method} -H "PRIVATE-TOKEN: $GITLAB_TOKEN" '${entry.url}'`;
}

const SECTION_TITLE =
  'mb-1 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase';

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
          className='rounded px-1.5 text-[11px] text-foreground-subtle hover:bg-white/6 hover:text-foreground'
        >
          {COPY.devToolbar.detail.copy}
        </button>
      </div>
      <pre className='max-h-56 overflow-auto rounded-lg bg-well p-2 font-mono text-[11.5px] leading-[18px] whitespace-pre-wrap text-foreground-muted ring-1 ring-white/6'>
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
    <aside className='flex w-[440px] shrink-0 flex-col gap-3 overflow-y-auto p-3 shadow-[inset_1px_0_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
      <div className='flex items-center gap-2'>
        <span className={cn('font-mono text-xs', statusTone(entry))}>{entry.status || 'err'}</span>
        <span className='min-w-0 flex-1 truncate font-mono text-xs' data-tip={entry.url}>
          {entry.method} <Private kind='secret'>/{entry.path}</Private>
        </span>
        <button
          type='button'
          aria-label={copy.close}
          onClick={onClose}
          className='grid size-5 place-items-center rounded text-foreground-subtle hover:bg-white/8 hover:text-foreground'
        >
          <FaTimes size={10} />
        </button>
      </div>
      {entry.error && (
        <div className='rounded-lg bg-negative/10 px-2.5 py-2 text-xs leading-[18px] text-[#F7B5C0]'>
          {entry.error}
          {limited && ` ${copy.rateLimited}`}
        </div>
      )}
      <Section title={copy.requestHeaders} headers={entry.requestHeaders ?? []} />
      <Body title={copy.requestBody} text={entry.requestBody} />
      <Section title={copy.responseHeaders} headers={entry.headers} />
      <Body title={copy.responseBody} text={entry.responseBody} />
      <div>
        <p className='mb-1 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
          {copy.timing}
        </p>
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
          {Math.round(entry.durationMs ?? 0)} ms · {formatSize(entry.size ?? 0)}
        </p>
      </div>
      <div className='mt-auto flex gap-1.5'>
        <button
          type='button'
          onClick={() => void navigator.clipboard.writeText(curlFor(entry))}
          className='h-6.5 rounded-md bg-secondary px-2.5 text-[12px] transition-colors hover:bg-[#2d2d2b]'
        >
          {copy.copyCurl}
        </button>
        <button
          type='button'
          onClick={() => void navigator.clipboard.writeText(entry.url)}
          className='h-6.5 rounded-md px-2.5 text-[12px] text-foreground-muted transition-colors hover:bg-white/6 hover:text-foreground'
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

function NetworkTable() {
  const columns = COPY.devToolbar.columns;
  const { data: requests = [] } = useQuery(networkLogQuery);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  // Requests ticked for copying. Ctrl or Cmd click toggles one, Shift click ticks a range.
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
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
    void navigator.clipboard.writeText(requestsAsText(chosen, withBodies));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const failed = requests.filter((entry) => entry.status === 0 || entry.status >= 400);
  return (
    <div className='flex min-h-0 flex-1'>
      <div className='flex min-w-0 flex-1 flex-col'>
        <div className='flex h-7 shrink-0 items-center gap-1 px-2 text-[11.5px] shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
          {picked.size === 0 ? (
            <>
              <span className='px-1 text-foreground-subtle'>{COPY.devToolbar.selectHint}</span>
              <button
                type='button'
                onClick={() => setPicked(new Set(requests.map((entry) => entry.id)))}
                className='h-5 rounded px-2 text-foreground-muted hover:bg-white/6 hover:text-foreground'
              >
                {COPY.devToolbar.selectAll}
              </button>
              {failed.length > 0 && (
                <button
                  type='button'
                  onClick={() => setPicked(new Set(failed.map((entry) => entry.id)))}
                  className='h-5 rounded px-2 text-negative hover:bg-white/6'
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
                className='h-5 rounded bg-white/8 px-2 text-foreground hover:bg-white/12'
              >
                {copied ? COPY.devToolbar.copied : COPY.devToolbar.copySummary}
              </button>
              <button
                type='button'
                onClick={() => copy(true)}
                className='h-5 rounded px-2 text-foreground-muted hover:bg-white/6 hover:text-foreground'
              >
                {COPY.devToolbar.copyWithBodies}
              </button>
              <button
                type='button'
                onClick={() => setPicked(new Set())}
                className='h-5 rounded px-2 text-foreground-muted hover:bg-white/6 hover:text-foreground'
              >
                {COPY.devToolbar.clearSelection}
              </button>
            </>
          )}
        </div>
        <div
          className={cn(
            NETWORK_GRID,
            'h-6.5 shrink-0 items-center px-3 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
          )}
        >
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
                  'h-6.5 w-full items-center border-b border-white/4 px-3 text-left font-mono text-[11.5px] transition-colors hover:bg-white/4',
                  entry.id === selectedId && 'bg-white/6',
                  picked.has(entry.id) && 'bg-info/12 shadow-[inset_2px_0_0_var(--color-info)]'
                )}
              >
                <span className='text-foreground-subtle'>{formatClock(entry.at ?? 0)}</span>
                <span className='text-[#9CC3FA]'>{entry.method}</span>
                <span className='min-w-0 truncate text-[#d9d7d1]'>
                  <Private kind='secret'>
                    <span className='text-foreground-subtle'>{entry.host}</span>/{entry.path}
                  </Private>
                </span>
                <span className={statusTone(entry)}>{entry.status || 'err'}</span>
                <span className='text-right text-foreground-muted tabular-nums'>
                  {Math.round(entry.durationMs ?? 0)} ms
                </span>
                <span className='text-right text-foreground-subtle'>
                  {formatSize(entry.size ?? 0)}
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

function formatClock(ms: number) {
  const date = new Date(ms);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

function LogRow({ entry }: { entry: LogEntry }) {
  return (
    <div className='border-b border-white/4 px-3 py-1 font-mono text-[11.5px] leading-[18px]'>
      <div className='flex items-center gap-2.5'>
        <span className='text-foreground-subtle'>{formatClock(entry.at ?? 0)}</span>
        <span className={entry.ok ? 'text-positive' : 'text-negative'}>
          {entry.ok ? 'ok' : 'fail'}
        </span>
        <span className='min-w-0 flex-1 truncate text-[#d9d7d1]'>{entry.command}</span>
        <span className='text-foreground-muted tabular-nums'>
          {Math.round(entry.durationMs ?? 0)} ms
        </span>
      </div>
      {entry.detail && (
        <div className='pl-[88px] whitespace-pre-wrap text-negative'>{entry.detail}</div>
      )}
    </div>
  );
}

function LogsTable() {
  const { data: logs = [] } = useQuery(devLogsQuery);
  if (logs.length === 0) {
    return <p className='p-4 text-xs text-foreground-subtle'>{COPY.devToolbar.empty.logs}</p>;
  }
  // Newest first, so fresh lines are in view without scrolling.
  return (
    <div className='min-h-0 flex-1 overflow-y-auto'>
      {[...logs].reverse().map((entry) => (
        <LogRow key={entry.id} entry={entry} />
      ))}
    </div>
  );
}

function useSyncState() {
  const { data } = useQuery<InboxSyncState>({
    queryKey: INBOX_SYNC_KEY,
    queryFn: () => EMPTY_SYNC,
    staleTime: Infinity
  });
  return data ?? EMPTY_SYNC;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className='flex items-center gap-3 py-1 font-mono text-[11.5px]'>
      <span className='w-32 shrink-0 text-foreground-subtle'>{label}</span>
      <span className={cn('min-w-0 flex-1 truncate', tone)}>{value}</span>
    </div>
  );
}

function SyncPanel() {
  const queryClient = useQueryClient();
  const sync = useSyncState();
  const { data: instances = [] } = useQuery(instancesQuery);
  return (
    <div className='min-h-0 flex-1 overflow-y-auto p-3'>
      <div className='mb-2 flex items-center gap-3'>
        <button
          type='button'
          disabled={sync.running || instances.length === 0}
          onClick={() => void refreshInbox(queryClient, true)}
          className='h-6.5 rounded-md bg-secondary px-2.5 text-[12px] transition-colors hover:bg-[#2d2d2b] disabled:opacity-50'
        >
          {sync.running ? COPY.devToolbar.syncing : COPY.devToolbar.syncNow}
        </button>
        <span className='text-xs text-foreground-subtle'>
          {sync.at === null
            ? COPY.devToolbar.empty.sync
            : COPY.devToolbar.lastSync(formatAge(sync.at / 1000))}
        </span>
      </div>
      {instances.map((instance) => (
        <Stat
          key={instance.id}
          label={instance.baseUrl.replace(/^https?:\/\//, '')}
          value={`${instance.username} · every ${instance.pollFocusedSecs} s open, ${instance.pollBackgroundSecs} s hidden`}
        />
      ))}
      {sync.errors.map((message) => (
        <p
          key={message}
          className='mt-2 rounded-md bg-negative/10 px-2.5 py-1.5 text-xs text-negative'
        >
          {message}
        </p>
      ))}
    </div>
  );
}

type DrawerProps = {
  tab: Tab;
  onTab: (tab: Tab) => void;
  onClose: () => void;
  onClear: () => void;
};

function DevDrawer({ tab, onTab, onClose, onClear }: DrawerProps) {
  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: DEV_DRAWER_HEIGHT, opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.28, ease: EASE }}
      className='mx-2 mt-1.5 flex shrink-0 flex-col overflow-hidden rounded-t-xl rounded-b-sm bg-well ring-1 ring-white/8'
    >
      <div className='flex h-9.5 shrink-0 items-center gap-1 px-2 shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
        {TABS.map((id) => (
          <button
            key={id}
            type='button'
            onClick={() => onTab(id)}
            className={cn(
              'inline-flex h-6.5 items-center rounded-[7px] px-2.5 text-[12.5px] text-foreground-muted transition-colors hover:text-foreground',
              tab === id && 'bg-secondary text-foreground'
            )}
          >
            {COPY.devToolbar.tabs[id]}
          </button>
        ))}
        <span className='flex-1' />
        <button
          type='button'
          aria-label={COPY.devToolbar.clear}
          onClick={onClear}
          className='grid size-6.5 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-white/6 hover:text-foreground'
        >
          <FaTrash size={11} />
        </button>
        <button
          type='button'
          aria-label={COPY.devToolbar.closeDrawer}
          onClick={onClose}
          className='grid size-6.5 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-white/6 hover:text-foreground'
        >
          <FaTimes size={12} />
        </button>
      </div>
      <AnimatePresence mode='wait' initial={false}>
        <motion.div
          key={tab}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          className='flex min-h-0 flex-1 flex-col'
        >
          {tab === 'network' ? (
            <NetworkTable />
          ) : tab === 'logs' ? (
            <LogsTable />
          ) : tab === 'sync' ? (
            <SyncPanel />
          ) : tab === 'cache' ? (
            <CachePanel />
          ) : tab === 'flags' ? (
            <FlagsPanel />
          ) : tab === 'performance' ? (
            <PerformancePanel />
          ) : (
            <p className='p-4 text-xs text-foreground-subtle'>{COPY.devToolbar.empty[tab]}</p>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

type ChipProps = {
  children: React.ReactNode;
  tone?: 'muted' | 'good' | 'bad';
  active?: boolean;
  onClick?: () => void;
};

const TONE = { muted: 'text-foreground-muted', good: 'text-positive', bad: 'text-negative' };

function Chip({ children, tone = 'muted', active, onClick }: ChipProps) {
  const className = cn(
    'inline-flex h-[22px] items-center gap-1.5 rounded-md px-2 font-mono text-[11.5px] whitespace-nowrap transition-colors',
    TONE[tone],
    onClick && 'hover:bg-white/6',
    active && 'bg-white/8 ring-1 ring-white/8'
  );
  return onClick ? (
    <button type='button' onClick={onClick} className={className}>
      {children}
    </button>
  ) : (
    <span className={className}>{children}</span>
  );
}

/** The frame rate. It owns its state, so a new number renders only this chip. */
function SyncChip({ onClick }: { onClick: () => void }) {
  const sync = useSyncState();
  const { data: instances = [] } = useQuery(instancesQuery);
  const failed = sync.errors.length > 0;
  const state =
    instances.length === 0
      ? 'no host'
      : sync.running
        ? 'syncing'
        : failed
          ? 'failed'
          : sync.at === null
            ? 'waiting'
            : `idle · ${formatAge(sync.at / 1000)}`;
  const dot = failed
    ? 'bg-negative'
    : sync.running
      ? 'bg-warning'
      : instances.length === 0
        ? 'bg-foreground-subtle'
        : 'bg-positive';
  return (
    <Chip onClick={onClick}>
      <span className={cn('size-1.5 rounded-full', dot)} />
      sync {state}
    </Chip>
  );
}

function CacheChip({ onClick }: { onClick: () => void }) {
  const { data } = useQuery(cacheSizeQuery);
  const size = data ?? 0;
  return <Chip onClick={onClick}>cache {formatBytes(size)}</Chip>;
}

function FpsChip({ onClick }: { onClick: () => void }) {
  const fps = useFps();
  return (
    <Chip tone={fps >= 55 ? 'good' : 'bad'} onClick={onClick}>
      {COPY.devToolbar.diffIdle} · {fps} fps
    </Chip>
  );
}

/** Debug builds: jump straight into onboarding to try it. It finishes like the real thing. */
function OnboardingChip() {
  const navigate = useNavigate();
  return (
    <Chip
      onClick={() => {
        // Try it without changing anything: no host, no repo, no setting is saved.
        setDryRun(true);
        void navigate({ to: '/onboarding' });
      }}
    >
      {COPY.onboarding.devFlag}
    </Chip>
  );
}

/** Debug builds: answer the Issues screens with made-up issues instead of asking the host. */
function IssuesFixturesChip() {
  const [on, setOn] = useSetting('issuesFixtures');
  return (
    <Chip active={on} onClick={() => setOn(!on)}>
      {COPY.issues.fixtures.label}
    </Chip>
  );
}

/**
 * A small pill in the bottom right corner of every debug build, so nobody mistakes it for a release.
 * It stays when the toolbar is hidden. A click shows or hides the toolbar. A red dot says a request failed.
 */
export function DevBadge() {
  const { devToolbarVisible, toggleDevToolbar } = useShell();
  const { data: requests = [] } = useQuery(networkLogQuery);
  const failed = requests.some((entry) => entry.status === 0 || entry.status >= 400);
  return (
    <button
      type='button'
      onClick={toggleDevToolbar}
      aria-label={COPY.devToolbar.badgeTip(devToolbarVisible)}
      data-tip={COPY.devToolbar.badgeTip(devToolbarVisible)}
      // The toolbar publishes its own height. The pill sits above it while it is open.
      style={{ bottom: 'calc(var(--shell-bottom, 0px) + 8px)' }}
      className='fixed right-3 z-50 inline-flex h-5 items-center gap-1 rounded-full bg-warning px-2 font-mono text-[10.5px] font-bold text-[#141413] shadow-[0_1px_4px_rgba(0,0,0,.4)] transition-transform hover:scale-105 active:scale-95'
    >
      {COPY.devToolbar.badge}
      {failed && (
        <span
          role='img'
          aria-label={COPY.devToolbar.badgeFailed}
          className='size-1.5 rounded-full bg-[#E5484D] ring-1 ring-[#141413]/40'
        />
      )}
    </button>
  );
}

function Divider() {
  return <span className='mx-0.75 h-3 w-px bg-white/9' />;
}

/**
 * Debug-only toolbar along the bottom of the window. It reserves its own height through
 * `--shell-bottom` so the fixed sidebar stops above it. Mount and unmount it inside
 * AnimatePresence so it slides in and out.
 */
export function DevToolbar() {
  const [tab, setTab] = useState<Tab | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const { data: logs = [] } = useQuery(devLogsQuery);
  const failedLogs = logs.filter((entry) => !entry.ok).length;
  const { data: requests = [] } = useQuery(networkLogQuery);
  const failedRequests = requests.filter(
    (entry) => entry.status === 0 || entry.status >= 400
  ).length;
  const clear = () => {
    if (tab === 'network') {
      void commands
        .clearNetworkLog()
        .then(() => queryClient.invalidateQueries({ queryKey: queryKeys.networkLog }));
    }
    if (tab === 'logs') {
      void commands
        .clearDevLogs()
        .then(() => queryClient.invalidateQueries({ queryKey: queryKeys.devLogs }));
    }
  };
  const toggle = (id: Tab) => setTab((current) => (current === id ? null : id));

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const publish = () =>
      document.documentElement.style.setProperty('--shell-bottom', `${root.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(root);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--shell-bottom');
    };
  }, []);

  return (
    <motion.div
      ref={rootRef}
      initial={{ height: 0 }}
      animate={{ height: 'auto' }}
      exit={{ height: 0 }}
      transition={{ duration: 0.28, ease: EASE }}
      className='shrink-0 overflow-hidden'
    >
      <AnimatePresence initial={false}>
        {tab && (
          <DevDrawer
            key='drawer'
            tab={tab}
            onTab={setTab}
            onClose={() => setTab(null)}
            onClear={clear}
          />
        )}
      </AnimatePresence>
      <footer
        className='flex items-center gap-0.5 px-2'
        style={{ height: DEV_TOOLBAR_FOOTER_HEIGHT }}
      >
        <span className='mr-1 inline-flex h-5 items-center rounded-[5px] bg-warning/15 px-2 font-mono text-[11px] font-semibold text-warning'>
          {COPY.devToolbar.badge}
        </span>
        <Chip>
          {__APP_VERSION__}-dev · {__GIT_HASH__}
        </Chip>
        <Divider />
        <Chip active={tab === 'network'} onClick={() => toggle('network')}>
          API {requests.length}
          {failedRequests > 0 && <span className='text-negative'>· {failedRequests} failed</span>}
        </Chip>
        <SyncChip onClick={() => toggle('sync')} />
        <Chip active={tab === 'logs'} onClick={() => toggle('logs')}>
          logs {logs.length}
          {failedLogs > 0 && <span className='text-negative'>· {failedLogs} failed</span>}
        </Chip>
        <CacheChip onClick={() => toggle('cache')} />
        <Divider />
        <FpsChip onClick={() => toggle('performance')} />
        <Divider />
        <OnboardingChip />
        <IssuesFixturesChip />
        <Chip onClick={() => toggle('flags')}>{STATS.flags} flags</Chip>
        <span className='flex-1' />
        <Chip>
          <kbd className='rounded bg-[#2a2a28] px-1.5 text-[11px] text-foreground-muted'>
            {isMac ? SHORTCUTS.devToolbar.mac : SHORTCUTS.devToolbar.other}
          </kbd>{' '}
          {COPY.devToolbar.hide}
        </Chip>
      </footer>
    </motion.div>
  );
}
