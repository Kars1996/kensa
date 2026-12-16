import { useCallback, useMemo, useState } from 'react';

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient
} from '@tanstack/react-query';

import type { Issue, IssueDetail, LinkedRequest } from '@/lib/bindings.gen';
import { commands, describeError } from '@/lib/ipc';
import {
  fixtureLinkRequest,
  fixtureSearchRequests,
  fixtureUnlinkRequest
} from '@/lib/issues-fixtures/requests';
import {
  requestKey,
  unresolvedIds,
  withKnownRequests,
  type KnownRequest
} from '@/lib/issues-requests';
import { inboxQuery, pastMergeRequestsQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';
import { LINK_STALE_MS, api, useIssueFixtures } from '@/lib/issues-queries/core';

import { COPY } from '@/constants';

export const requestIssuesQuery = (
  fixtures: boolean,
  instanceId: number,
  projectId: number,
  iid: number
) =>
  queryOptions({
    queryKey: queryKeys.requestIssues(fixtures, instanceId, projectId, iid),
    queryFn: () => api(fixtures).requestIssues(instanceId, projectId, iid),
    staleTime: LINK_STALE_MS
  });

const requestSuggestionsQuery = (
  fixtures: boolean,
  instanceId: number,
  projectId: number,
  iid: number
) =>
  queryOptions({
    queryKey: queryKeys.requestSuggestions(fixtures, instanceId, projectId, iid),
    queryFn: () => api(fixtures).suggestions(instanceId, projectId, iid),
    staleTime: LINK_STALE_MS
  });

/** The issues linked to a request. `enabled` is off for a host that has no issues. */
export function useRequestIssues(
  instanceId: number,
  projectId: number,
  iid: number,
  enabled: boolean
) {
  const fixtures = useIssueFixtures();
  return useQuery({ ...requestIssuesQuery(fixtures, instanceId, projectId, iid), enabled });
}

/** The issues a request names in its text but is not linked to yet. */
export function useRequestSuggestions(
  instanceId: number,
  projectId: number,
  iid: number,
  enabled: boolean
) {
  const fixtures = useIssueFixtures();
  return useQuery({ ...requestSuggestionsQuery(fixtures, instanceId, projectId, iid), enabled });
}

type LinkVariables = {
  instanceId: number;
  projectId: number;
  iid: number;
  issueId: number;
  /** The row to show at once on the request. Without it the request list waits for the host. */
  issue?: Issue;
  /** The request to show at once on the issue. Without it the issue page waits for the host. */
  request?: LinkedRequest;
  /** The `Project/repo` of a request found on the host, which the inbox cache does not know. */
  projectPath?: string;
};

type LinkContext = {
  requestKey: ReturnType<typeof queryKeys.requestIssues>;
  suggestionKey: ReturnType<typeof queryKeys.requestSuggestions>;
  detailKey: ReturnType<typeof queryKeys.issueDetail>;
  issues: Issue[] | undefined;
  suggestions: Issue[] | undefined;
  detail: IssueDetail | undefined;
};

const sameRequest = (a: Pick<LinkedRequest, 'projectId' | 'iid'>, b: LinkVariables) =>
  a.projectId === b.projectId && a.iid === b.iid;

/**
 * Link or unlink an issue and a request from either side. The change shows on the request card and
 * on the issue page at once, and is taken back with an error when the host refuses it.
 */
export function useRequestLinks() {
  const client = useQueryClient();
  const fixtures = useIssueFixtures();
  const { showError } = useShellActions();

  const options = (linking: boolean) => ({
    mutationFn: (vars: LinkVariables) => {
      const { instanceId, projectId, iid, issueId } = vars;
      if (fixtures) {
        return linking
          ? fixtureLinkRequest(projectId, iid, issueId, vars.request)
          : fixtureUnlinkRequest(projectId, iid, issueId);
      }
      if (linking && vars.projectPath) {
        return commands.linkIssueToRequestByPath(instanceId, vars.projectPath, iid, issueId);
      }
      return (linking ? commands.linkIssueToRequest : commands.unlinkIssueFromRequest)(
        instanceId,
        projectId,
        iid,
        issueId
      );
    },
    onMutate: async (vars: LinkVariables): Promise<LinkContext> => {
      const requestKey = queryKeys.requestIssues(
        fixtures,
        vars.instanceId,
        vars.projectId,
        vars.iid
      );
      const suggestionKey = queryKeys.requestSuggestions(
        fixtures,
        vars.instanceId,
        vars.projectId,
        vars.iid
      );
      const detailKey = queryKeys.issueDetail(fixtures, vars.instanceId, vars.issueId);
      await client.cancelQueries({ queryKey: [...queryKeys.issues, 'request'] });
      const before: LinkContext = {
        requestKey,
        suggestionKey,
        detailKey,
        issues: client.getQueryData<Issue[]>(requestKey),
        suggestions: client.getQueryData<Issue[]>(suggestionKey),
        detail: client.getQueryData<IssueDetail>(detailKey)
      };
      const { issue, request } = vars;
      if (issue) {
        client.setQueryData<Issue[]>(requestKey, (old) => {
          if (!old) return old;
          const rest = old.filter((row) => row.id !== vars.issueId);
          return linking ? [...rest, issue] : rest;
        });
      }
      if (linking) {
        client.setQueryData<Issue[]>(suggestionKey, (old) =>
          old?.filter((row) => row.id !== vars.issueId)
        );
      }
      if (request) {
        client.setQueryData<IssueDetail>(detailKey, (old) => {
          if (!old) return old;
          const rest = old.requests.filter((item) => !sameRequest(item, vars));
          return { ...old, requests: linking ? [...rest, request] : rest };
        });
      }
      return before;
    },
    onError: (error: unknown, _vars: LinkVariables, before: LinkContext | undefined) => {
      if (before) {
        client.setQueryData(before.requestKey, before.issues);
        client.setQueryData(before.suggestionKey, before.suggestions);
        client.setQueryData(before.detailKey, before.detail);
      }
      showError(
        linking ? COPY.issues.errors.link : COPY.issues.errors.unlink,
        describeError(error)
      );
    },
    onSettled: (_data: unknown, _error: unknown, vars: LinkVariables) => {
      void client.invalidateQueries({ queryKey: [...queryKeys.issues, 'request'] });
      void client.invalidateQueries({ queryKey: [...queryKeys.issues, 'suggestions'] });
      void client.invalidateQueries({
        queryKey: queryKeys.issueDetail(fixtures, vars.instanceId, vars.issueId)
      });
    }
  });

  const link = useMutation(options(true));
  const unlink = useMutation(options(false));
  return { link, unlink };
}

/** Search pull requests on the host. It runs only when `mutate` is called, from a button. */
export function useRequestSearch(instanceId: number) {
  const fixtures = useIssueFixtures();
  const { showError } = useShellActions();
  return useMutation({
    mutationFn: (query: string) =>
      fixtures ? fixtureSearchRequests(query) : commands.searchPullRequests(instanceId, query),
    onError: (error) => showError(COPY.issues.errors.searchRequests, describeError(error))
  });
}

type KnownRecord = Record<string, KnownRequest>;

/** Keep what was read about some pull requests, so every row that links them can show it. */
export function learnRequests(client: QueryClient, fixtures: boolean, list: KnownRequest[]) {
  client.setQueryData<KnownRecord>(queryKeys.issueRequests(fixtures), (old) => {
    const next = { ...(old ?? {}) };
    let changed = false;
    for (const item of list) {
      const key = requestKey(item.instanceId, item.iid);
      if (next[key]?.state !== item.state || next[key]?.title !== item.title) {
        next[key] = item;
        changed = true;
      }
    }
    return changed ? next : old;
  });
}

/**
 * What is known about pull requests with no call to the host: the open ones of the inbox, the
 * merged and closed ones of lists that were opened before, and what a page or a click read. The
 * rows come back with the state of their requests refined, and `load` reads the rest on a click.
 */
export function useIssueRequests(issues: Issue[]) {
  const fixtures = useIssueFixtures();
  const client = useQueryClient();
  const { showError } = useShellActions();
  const { data: inbox } = useQuery(inboxQuery);
  // These two never ask the host here. They only show what an earlier visit saved.
  const merged = useQuery({ ...pastMergeRequestsQuery('merged'), enabled: false });
  const closed = useQuery({ ...pastMergeRequestsQuery('closed'), enabled: false });
  const { data: loaded } = useQuery({
    queryKey: queryKeys.issueRequests(fixtures),
    queryFn: () => ({}) as KnownRecord,
    initialData: {} as KnownRecord,
    staleTime: Infinity
  });
  const [loading, setLoading] = useState(false);

  const known = useMemo(() => {
    const map = new Map<string, KnownRequest>();
    const add = (rows: typeof inbox, state: KnownRequest['state']) => {
      for (const row of rows ?? []) {
        map.set(requestKey(row.instanceId, row.iid), {
          instanceId: row.instanceId,
          projectId: row.projectId,
          iid: row.iid,
          title: row.title,
          webUrl: row.webUrl,
          state,
          repo: row.projectPath,
          author: row.author.name,
          draft: row.draft
        });
      }
    };
    add(merged.data, 'merged');
    add(closed.data, 'closed');
    add(inbox, 'open');
    for (const [key, item] of Object.entries(loaded)) map.set(key, item);
    return map;
  }, [inbox, merged.data, closed.data, loaded]);

  const refined = useMemo(() => withKnownRequests(issues, known), [issues, known]);

  /** Read the state of the requests of these rows from the host, one call for each request. */
  const load = useCallback(
    async (rows: Issue[]) => {
      const byHost = new Map<number, Issue[]>();
      for (const row of rows)
        byHost.set(row.instanceId, [...(byHost.get(row.instanceId) ?? []), row]);
      setLoading(true);
      try {
        for (const [instanceId, group] of byHost) {
          const ids = unresolvedIds(group, known);
          if (ids.length === 0) continue;
          learnRequests(client, fixtures, await api(fixtures).loadRequests(instanceId, ids));
        }
      } catch (error) {
        showError(COPY.issues.errors.loadRequests, describeError(error));
      } finally {
        setLoading(false);
      }
    },
    [client, fixtures, known, showError]
  );

  return { issues: refined, known, load, loading };
}
