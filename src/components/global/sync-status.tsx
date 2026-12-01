import { useEffect, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FaSyncAlt } from 'react-icons/fa';

import {
  EMPTY_SYNC,
  INBOX_SYNC_KEY,
  refreshInbox,
  type InboxSyncState
} from '@/hooks/use-inbox-sync';
import { formatAge } from '@/lib/format';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

type Props = {
  /** When the last refresh ended, in milliseconds. `null` when it has not run. */
  at: number | null;
  running: boolean;
  /** What went wrong the last time. Any entry puts the slot in its error state. */
  errors?: string[];
  /** Force the offline state. It follows the window's connection when not given. */
  offline?: boolean;
  onRefresh: () => void;
  /** The shortcut shown in the tooltip, such as "Ctrl R". */
  shortcut?: string;
  className?: string;
};

/** `true` while the window has no network. */
function useOffline() {
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const down = () => setOffline(true);
    const up = () => setOffline(false);
    window.addEventListener('offline', down);
    window.addEventListener('online', up);
    return () => {
      window.removeEventListener('offline', down);
      window.removeEventListener('online', up);
    };
  }, []);
  return offline;
}

/** A clock that ticks every half minute, so "2 m ago" stays true without a refresh. */
function useTick() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 30_000);
    return () => clearInterval(timer);
  }, []);
}

/**
 * A refresh button with its status next to it. The status has a fixed width of 16 characters and
 * tabular numbers, so a new label never moves the buttons around it: the text swaps in place and
 * is cut with an ellipsis when it does not fit. The full sentence is in the tooltip. While a sync
 * runs a spinner takes the place of the icon, an error is tinted with the negative colour and an
 * offline window with the warning colour.
 */
export function SyncStatus({
  at,
  running,
  errors = [],
  offline: forcedOffline,
  onRefresh,
  shortcut,
  className
}: Props) {
  const copy = COPY.sync;
  const networkOffline = useOffline();
  const offline = forcedOffline ?? networkOffline;
  useTick();
  const failed = errors.length > 0;
  const age = at === null ? null : formatAge(at / 1000);
  const text = running
    ? copy.syncing
    : offline
      ? copy.offline
      : failed
        ? copy.failed
        : age === null
          ? copy.notSynced
          : age === 'now'
            ? copy.justNow
            : copy.ago(age);
  const tip = running
    ? copy.syncing
    : offline
      ? copy.offlineHint
      : failed
        ? `${copy.failed}: ${errors.join(' · ')}`
        : `${text}${at === null ? '' : ` · ${new Date(at).toLocaleTimeString()}`}`;
  const tone = running
    ? 'text-foreground-subtle'
    : offline
      ? 'text-warning'
      : failed
        ? 'text-negative'
        : 'text-foreground-subtle';
  return (
    <div className={cn('flex shrink-0 items-center gap-0.5', className)}>
      <span
        role='status'
        data-tip={tip}
        className={cn(
          'block w-[16ch] truncate text-right text-xs tabular-nums transition-colors',
          tone
        )}
      >
        {text}
      </span>
      <button
        type='button'
        onClick={onRefresh}
        disabled={running}
        aria-label={copy.refresh}
        data-tip={shortcut ? `${copy.refresh} (${shortcut})` : copy.refresh}
        className='grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-60 motion-reduce:transition-none'
      >
        <FaSyncAlt size={12} className={cn(running && 'animate-spin motion-reduce:animate-none')} />
      </button>
    </div>
  );
}

/** The sync status of the inbox. Every page that lists inbox rows puts this in its header. */
export function InboxSyncStatus({ className }: { className?: string }) {
  const queryClient = useQueryClient();
  const { data: sync = EMPTY_SYNC } = useQuery<InboxSyncState>({
    queryKey: INBOX_SYNC_KEY,
    queryFn: () => EMPTY_SYNC,
    staleTime: Infinity
  });
  return (
    <SyncStatus
      at={sync.at}
      running={sync.running}
      errors={sync.errors}
      onRefresh={() => void refreshInbox(queryClient, true)}
      className={className}
    />
  );
}
