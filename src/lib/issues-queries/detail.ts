import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  queryOptions,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient
} from '@tanstack/react-query';

import type { Issue, IssueDetail } from '@/lib/bindings.gen';
import { issuesFrom } from '@/lib/issue-cache';
import { baseFilter } from '@/lib/issues-model';
import { OPTIONS_STALE_MS, api, useIssueFixtures } from '@/lib/issues-queries/core';
import { isDue, issueListQuery, once } from '@/lib/issues-queries/list';
import { learnRequests } from '@/lib/issues-queries/requests';
import { missingParents } from '@/lib/issues-tree';
import { issueKey } from '@/lib/keys';
import { queryKeys } from '@/lib/query-keys';

export const issueDetailQuery = (fixtures: boolean, instanceId: number, id: number) =>
  queryOptions({
    queryKey: queryKeys.issueDetail(fixtures, instanceId, id),
    queryFn: () => api(fixtures).get(instanceId, id),
    staleTime: Infinity,
    refetchOnWindowFocus: false
  });

export const issueOptionsQuery = (fixtures: boolean, instanceId: number, project: string | null) =>
  queryOptions({
    queryKey: queryKeys.issueOptions(fixtures, instanceId, project),
    queryFn: () => api(fixtures).options(instanceId, project),
    staleTime: OPTIONS_STALE_MS
  });

export function useIssueOptions(instanceId: number, project: string | null, enabled = true) {
  const fixtures = useIssueFixtures();
  return useQuery({ ...issueOptionsQuery(fixtures, instanceId, project), enabled });
}

/** The queries saved on each of these accounts, together, each with the account it is on. */
export function useSavedQueries(instanceIds: number[], project: string | null, enabled: boolean) {
  const fixtures = useIssueFixtures();
  return useQueries({
    queries: instanceIds.map((instanceId) => ({
      queryKey: queryKeys.savedQueries(fixtures, instanceId, project),
      queryFn: () => api(fixtures).savedQueries(instanceId, project),
      staleTime: OPTIONS_STALE_MS,
      enabled
    })),
    combine: (results) => ({
      queries: results.flatMap((result, index) =>
        (result.data ?? []).map((query) => ({ ...query, instanceId: instanceIds[index] }))
      ),
      pending: results.some((result) => result.isPending),
      error: results.find((result) => result.error)?.error ?? null
    })
  });
}

/**
 * One issue. The saved copy shows first, and an old one is read again in the background. `refresh`
 * reads it now. A failed read keeps the saved copy and says so.
 */
export function useIssueDetail(instanceId: number, id: number) {
  const fixtures = useIssueFixtures();
  const client = useQueryClient();
  const query = useQuery(issueDetailQuery(fixtures, instanceId, id));
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<unknown>(null);
  const key = queryKeys.issueDetail(fixtures, instanceId, id);
  const fetchedAt = query.data?.fetchedAt ?? null;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const fresh = await once(JSON.stringify(key), () =>
        api(fixtures).refreshDetail(instanceId, id)
      );
      client.setQueryData(key, fresh);
      setRefreshError(null);
    } catch (error) {
      setRefreshError(error);
    } finally {
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, fixtures, instanceId, id]);

  const requests = query.data?.requests;
  useEffect(() => {
    if (requests && requests.length > 0) learnRequests(client, fixtures, requests);
  }, [client, fixtures, requests]);

  const hasData = query.data !== undefined;
  useEffect(() => {
    if (!hasData || !isDue(JSON.stringify(key), fetchedAt)) return;
    // Started after the render, so the saved copy paints first.
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasData, fetchedAt, refresh]);

  return { ...query, refreshing, refreshError, refresh };
}

/** The ways to find an issue to link: mine, recent, a search, or an exact number. */
export function useIssueSearch(instanceId: number, query: string, enabled: boolean) {
  const fixtures = useIssueFixtures();
  const text = query.trim();
  const number = /^(?:ab)?#?(\d{1,9})$/i.exec(text);
  const base = baseFilter('all', false);
  const mine = useQuery({
    ...issueListQuery(fixtures, instanceId, { ...base, scope: 'assigned' as const }),
    enabled
  });
  const recent = useQuery({
    ...issueListQuery(fixtures, instanceId, { ...base, scope: 'recent' as const }),
    enabled
  });
  const searching = text !== '' && number === null;
  const found = useQuery({
    ...issueListQuery(fixtures, instanceId, { ...base, query: text }),
    enabled: enabled && searching
  });
  const exact = useQuery({
    ...issueDetailQuery(fixtures, instanceId, Number(number?.[1] ?? 0)),
    enabled: enabled && number !== null,
    retry: false
  });
  return {
    mine: mine.data?.issues ?? [],
    recent: recent.data?.issues ?? [],
    found: found.data?.issues ?? [],
    exact: exact.data?.issue ?? null,
    searching: text !== '',
    pending: searching ? found.isPending : number ? exact.isPending : mine.isPending
  };
}

/**
 * A work item the query client already holds, from a list, a request's links or a page. This
 * never asks the host, so it is safe to call for every mention on a screen.
 */
function findCachedIssue(
  client: QueryClient,
  fixtures: boolean,
  instanceId: number,
  id: number
): Issue | undefined {
  const ours = (key: readonly unknown[]) => key[2] === fixtures && key[3] === instanceId;
  const detail = client.getQueryData<IssueDetail>(queryKeys.issueDetail(fixtures, instanceId, id));
  if (detail) return detail.issue;
  for (const scope of ['list', 'request', 'suggestions']) {
    for (const [key, rows] of client.getQueriesData<unknown>({
      queryKey: [...queryKeys.issues, scope]
    })) {
      const hit = ours(key) ? issuesFrom(rows).find((row) => row.id === id) : undefined;
      if (hit) return hit;
    }
  }
  for (const [key, page] of client.getQueriesData<IssueDetail>({
    queryKey: [...queryKeys.issues, 'detail']
  })) {
    if (!ours(key) || !page) continue;
    const hit = [page.parent, ...page.children].find((row) => row?.id === id);
    if (hit) return hit;
  }
  return undefined;
}

/**
 * One `#123` in a text. A work item that a cache holds is known at once. Any other number may or
 * may not be one, so nothing is asked until `check` runs, which only a click does.
 */
export function useIssueMention(instanceId: number, id: number) {
  const fixtures = useIssueFixtures();
  const client = useQueryClient();
  const query = useQuery({
    ...issueDetailQuery(fixtures, instanceId, id),
    enabled: false,
    retry: false
  });
  return {
    issue: query.data?.issue ?? findCachedIssue(client, fixtures, instanceId, id),
    checking: query.isFetching,
    missing: query.isError,
    check: () => void query.refetch()
  };
}

/**
 * The parents of some issues that the list does not hold. A parent that a cache has is used at once,
 * as it costs nothing. Any other is read from the host only when `load` is on, which a click turns
 * on, so opening the tree never asks for more than the list.
 */
export function useIssueParents(source: Issue[], known: Issue[], load: boolean) {
  const fixtures = useIssueFixtures();
  const client = useQueryClient();
  const missing = missingParents(source, known);
  const signature = missing.map((item) => `${item.instanceId}:${item.id}`).join(',');
  const cached = useMemo(
    () =>
      missing.flatMap((item) => findCachedIssue(client, fixtures, item.instanceId, item.id) ?? []),
    // The list of missing parents is rebuilt on each render, so its content is the dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, fixtures, signature]
  );
  const have = new Set(cached.map(issueKey));
  const remaining = missing.filter((item) => !have.has(issueKey(item)));
  const fetched = useQueries({
    queries: remaining.map((item) => ({
      ...issueDetailQuery(fixtures, item.instanceId, item.id),
      enabled: load,
      retry: false
    }))
  });
  const parents = [...cached, ...fetched.flatMap((result) => result.data?.issue ?? [])];
  return {
    parents,
    /** Parents named by the list that are not known yet. */
    unresolved: remaining.length - fetched.filter((result) => result.data !== undefined).length,
    loading: fetched.some((result) => result.isFetching)
  };
}

/**
 * The parents above an issue, from the top down, up to three levels. The nearest one is the
 * detail's own parent. The ones above it are read from the cache or the host as the page opens.
 */
export function useAncestors(parent: Issue | null | undefined) {
  const fixtures = useIssueFixtures();
  const second = useQuery({
    ...issueDetailQuery(fixtures, parent?.instanceId ?? 0, parent?.parentId ?? 0),
    enabled: Boolean(parent) && parent?.parentId !== null && parent?.parentId !== undefined,
    retry: false
  });
  const above = second.data?.issue ?? null;
  const third = useQuery({
    ...issueDetailQuery(fixtures, above?.instanceId ?? 0, above?.parentId ?? 0),
    enabled: above !== null && above.parentId !== null,
    retry: false
  });
  return [third.data?.issue ?? null, above, parent ?? null].flatMap((item) => item ?? []);
}
