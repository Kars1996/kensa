import { useCallback, useEffect } from 'react';

import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { commands } from '@/lib/ipc';
import type { MergeRequestRow } from '@/lib/ipc';
import { announce, diffInbox, pruneLocalState, pruneUnread } from '@/lib/notify';
import { instancesQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';

/** When the last refresh ended and what went wrong. It lives in the query cache. */
export type InboxSyncState = { at: number | null; running: boolean; errors: string[] };

export const INBOX_SYNC_KEY = ['inbox-sync'] as const;
export const EMPTY_SYNC: InboxSyncState = { at: null, running: false, errors: [] };

// Never refresh twice inside this window, unless the user asks. Focus changes cannot flood GitLab.
const MIN_GAP_MS = 15_000;

let running = false;
let lastRun = 0;

/** Ask GitLab for the inbox, save it, and record how it went. `force` skips the minimum gap. */
export async function refreshInbox(queryClient: QueryClient, force = false) {
  if (running || (!force && Date.now() - lastRun < MIN_GAP_MS)) return;
  running = true;
  queryClient.setQueryData<InboxSyncState>(INBOX_SYNC_KEY, (state) => ({
    ...(state ?? EMPTY_SYNC),
    running: true
  }));
  try {
    const before = queryClient.getQueryData<MergeRequestRow[]>(queryKeys.inbox);
    const result = await commands.refreshInbox();
    queryClient.setQueryData(queryKeys.inbox, result.rows);
    if (result.errors.length === 0) {
      pruneUnread(queryClient, result.rows);
      pruneLocalState(queryClient, result.rows);
    }
    // The first sync only fills the list. Later ones tell the user what is new.
    if (before !== undefined && before.length + result.rows.length > 0 && lastRun > 0) {
      void announce(queryClient, diffInbox(before, result.rows));
    }
    queryClient.setQueryData<InboxSyncState>(INBOX_SYNC_KEY, {
      at: Date.now(),
      running: false,
      errors: result.errors
    });
  } catch (error) {
    queryClient.setQueryData<InboxSyncState>(INBOX_SYNC_KEY, {
      at: Date.now(),
      running: false,
      errors: [error instanceof Error ? error.message : String(error)]
    });
  } finally {
    lastRun = Date.now();
    running = false;
  }
}

/**
 * Keep the inbox current. It refreshes at start, when the window gains focus, and on an interval
 * while the window is open. The cached rows show first, so the page never waits for this.
 */
export function useInboxSync() {
  const queryClient = useQueryClient();
  const { data: instances = [] } = useQuery(instancesQuery);
  const refresh = useCallback(() => refreshInbox(queryClient), [queryClient]);

  // The shortest interval any host asks for while the window is open.
  const intervalMs = Math.min(...instances.map((instance) => instance.pollFocusedSecs), 60) * 1000;
  const hasHost = instances.length > 0;

  useEffect(() => {
    if (!hasHost) return;
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    const timer = setInterval(() => {
      if (document.hasFocus()) void refresh();
    }, intervalMs);
    return () => {
      window.removeEventListener('focus', onFocus);
      clearInterval(timer);
    };
  }, [hasHost, intervalMs, refresh]);

  return refresh;
}
