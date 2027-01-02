import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  queryOptions,
  useQueries,
  useQueryClient,
  type QueryClient,
  type UseQueryResult
} from '@tanstack/react-query';

import type { IssueFilter, IssuePage, IssuePerson } from '@/lib/bindings.gen';
import { appendRows, baseFilter, narrowFilter, SAVED_STALE_MS } from '@/lib/issues-model';
import { RETRY_GAP_MS, api, useIssueFixtures, useIssueInstances } from '@/lib/issues-queries/core';
import { issueKey } from '@/lib/keys';
import { queryKeys } from '@/lib/query-keys';

import type { IssuesView } from '@/constants/settings';

// A saved list never changes on its own, so the query keeps it for good. The host is asked only by
// `refreshList`, which the screen calls when the saved copy is old or the user presses Refresh.
export const issueListQuery = (fixtures: boolean, instanceId: number, filter: IssueFilter) =>
  queryOptions({
    queryKey: queryKeys.issueList(fixtures, instanceId, filter),
    queryFn: () => api(fixtures).list(instanceId, filter),
    staleTime: Infinity,
    refetchOnWindowFocus: false
  });

const inFlight = new Map<string, Promise<unknown>>();

const lastTried = new Map<string, number>();

/** Run a refresh once at a time per key, and remember when it was tried. */
export function once<T>(key: string, run: () => Promise<T>): Promise<T> {
  const running = inFlight.get(key) as Promise<T> | undefined;
  if (running) return running;
  lastTried.set(key, Date.now());
  const started = run().finally(() => inFlight.delete(key));
  inFlight.set(key, started);
  return started;
}

/** The rows of a refreshed first page, then whatever "load more" added after them. */
const mergeRefresh = (old: IssuePage | undefined, fresh: IssuePage): IssuePage => {
  if (!old || old.issues.length <= fresh.issues.length) return fresh;
  const fresher = new Set(fresh.issues.map(issueKey));
  const tail = old.issues.slice(fresh.issues.length).filter((row) => !fresher.has(issueKey(row)));
  return { ...fresh, issues: [...fresh.issues, ...tail] };
};

/** Read one list from the host and put it in the cache. A failure leaves the saved list in place. */
async function refreshList(
  client: QueryClient,
  fixtures: boolean,
  instanceId: number,
  filter: IssueFilter
) {
  const key = queryKeys.issueList(fixtures, instanceId, filter);
  const fresh = await once(JSON.stringify(key), () => api(fixtures).refresh(instanceId, filter));
  client.setQueryData<IssuePage>(key, (old) => mergeRefresh(old, fresh));
}

/** Read a saved list again when it is old, unless it was tried a moment ago. */
export const isDue = (key: string, fetchedAt: number | null) =>
  (fetchedAt === null || Date.now() - fetchedAt > SAVED_STALE_MS) &&
  Date.now() - (lastTried.get(key) ?? 0) > RETRY_GAP_MS;

type Pages = { pages: Array<IssuePage | undefined>; errors: unknown[] };

// Outside the hook so the same function is used every render and the result is only rebuilt when
// an answer changes.
const combinePages = (results: Array<UseQueryResult<IssuePage, unknown>>): Pages => ({
  pages: results.map((result) => result.data),
  errors: results.map((result) => (result.isError ? (result.error ?? true) : null))
});

/**
 * Every account's list for one scope, put together. The saved list shows first. When it is old it
 * is read again in the background, and Refresh reads it now. A header chip or a search that the
 * loaded rows cannot answer on their own (the list is longer than a page) asks the host too.
 */
export function useIssueList(
  scope: IssueFilter['scope'],
  includeClosed: boolean,
  focus: number,
  narrowing: { view: IssuesView; query: string }
) {
  const fixtures = useIssueFixtures();
  const { instances, loaded } = useIssueInstances();
  const client = useQueryClient();
  const { savedQuery } = narrowing.view;
  const only = savedQuery?.instanceId ?? focus;
  const targets = useMemo(
    () => instances.filter((instance) => only === 0 || instance.id === only),
    [instances, only]
  );
  const base = useMemo(
    () => baseFilter(scope, includeClosed, savedQuery),
    [scope, includeClosed, savedQuery]
  );

  const baseOut = useQueries({
    queries: targets.map((instance) => issueListQuery(fixtures, instance.id, base)),
    combine: combinePages
  });
  // People seen in the loaded rows: the host filters by sign-in name, the chips keep ids.
  const people = useMemo(
    () =>
      baseOut.pages
        .flatMap((page) => page?.issues ?? [])
        .flatMap((issue) => (issue.assignee ? [issue.assignee] : [])),
    [baseOut]
  );
  const narrow = useMemo(
    () => narrowFilter(base, narrowing.view, narrowing.query, people),
    [base, narrowing.view, narrowing.query, people]
  );
  const narrowOut = useQueries({
    queries: targets.map((instance, index) => {
      const page = baseOut.pages[index];
      const truncated = page !== undefined && page.total > page.issues.length;
      // Off, it shares the list above, so it costs nothing.
      return {
        ...issueListQuery(fixtures, instance.id, narrow && truncated ? narrow : base),
        enabled: narrow !== null && truncated
      };
    }),
    combine: combinePages
  });

  const shown = useMemo(
    () =>
      targets.map((instance, index) => {
        const wide = narrow !== null ? narrowOut.pages[index] : undefined;
        return {
          instance,
          filter: wide && narrow ? narrow : base,
          page: wide ?? baseOut.pages[index],
          error: baseOut.errors[index]
        };
      }),
    [targets, narrow, narrowOut, baseOut, base]
  );

  const issues = useMemo(() => shown.flatMap((entry) => entry.page?.issues ?? []), [shown]);
  const total = shown.reduce((sum, entry) => sum + (entry.page?.total ?? 0), 0);
  const me: IssuePerson | null = shown.find((entry) => entry.page)?.page?.me ?? null;
  const times = shown.flatMap((entry) => (entry.page?.fetchedAt ? [entry.page.fetchedAt] : []));
  const fetchedAt = times.length > 0 ? Math.min(...times) : null;
  const answered = shown.filter((entry) => entry.page !== undefined).length;
  const failures = shown.flatMap((entry) =>
    entry.error ? [{ instance: entry.instance, error: entry.error }] : []
  );
  const pending =
    shown.length === 0 || shown.every((entry) => entry.page === undefined && !entry.error);

  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState<unknown[]>([]);
  const shownRef = useRef(shown);
  useEffect(() => {
    shownRef.current = shown;
  });

  const refresh = useCallback(async () => {
    setRefreshing(true);
    const settled = await Promise.allSettled(
      shownRef.current.map((entry) =>
        refreshList(client, fixtures, entry.instance.id, entry.filter)
      )
    );
    setRefreshFailed(
      settled.flatMap((result) => (result.status === 'rejected' ? [result.reason as unknown] : []))
    );
    setRefreshing(false);
    // A list that never loaded (no saved copy, and the host failed) tries the plain load again.
    void client.invalidateQueries({
      queryKey: [...queryKeys.issues, 'list'],
      predicate: (query) => query.state.status === 'error'
    });
  }, [client, fixtures]);

  // A saved copy that is old is read again, without the user asking: when it shows, and when the
  // window comes back into focus.
  const dueKey = shown
    .map((entry) => `${entry.instance.id}:${entry.page?.fetchedAt ?? 'none'}`)
    .join('|');
  useEffect(() => {
    const refreshIfDue = () => {
      const due = shownRef.current.some(
        (entry) =>
          entry.page !== undefined &&
          isDue(
            JSON.stringify(queryKeys.issueList(fixtures, entry.instance.id, entry.filter)),
            entry.page.fetchedAt
          )
      );
      if (due) void refresh();
    };
    refreshIfDue();
    window.addEventListener('focus', refreshIfDue);
    return () => window.removeEventListener('focus', refreshIfDue);
  }, [dueKey, fixtures, refresh]);

  const [loadingMore, setLoadingMore] = useState(false);
  const hasMore = shown.some((entry) => entry.page && entry.page.total > entry.page.issues.length);
  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try {
      await Promise.all(
        shownRef.current.map(async (entry) => {
          const page = entry.page;
          if (!page || page.total <= page.issues.length) return;
          const more = await api(fixtures).list(entry.instance.id, {
            ...entry.filter,
            offset: page.issues.length
          });
          client.setQueryData<IssuePage>(
            queryKeys.issueList(fixtures, entry.instance.id, entry.filter),
            (old) =>
              old && { ...old, issues: appendRows(old.issues, more.issues), total: more.total }
          );
        })
      );
    } finally {
      setLoadingMore(false);
    }
  }, [client, fixtures]);

  return {
    issues,
    total,
    me,
    fetchedAt,
    pending,
    answered,
    failures,
    refreshing,
    refreshFailed,
    refresh,
    loadMore,
    loadingMore,
    hasMore,
    instances,
    targets,
    loaded
  };
}
