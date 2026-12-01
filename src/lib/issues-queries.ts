import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult
} from '@tanstack/react-query';

import { useSetting } from '@/hooks/use-setting';
import type {
  Instance,
  Issue,
  IssueComment,
  IssueDetail,
  IssueFilter,
  IssuePage,
  IssuePatch,
  IssuePerson,
  LinkedRequest,
  NewIssue
} from '@/lib/bindings.gen';
import { hostOf } from '@/lib/hosts';
import { commands, describeError } from '@/lib/ipc';
import {
  fixtureComment,
  fixtureCreate,
  fixtureDeleteComment,
  fixtureEditComment,
  fixtureGet,
  fixtureLinkRequest,
  fixtureList,
  fixtureOptions,
  fixtureRefreshDetail,
  fixtureRefreshList,
  fixtureRequestIssues,
  fixtureSuggestions,
  fixtureUnlinkRequest,
  fixtureUpdate,
  fixtureUpload,
  FIXTURE_INSTANCE_ID
} from '@/lib/issues-fixtures';
import {
  appendRows,
  applyChange,
  baseFilter,
  issueKey,
  narrowFilter,
  SAVED_STALE_MS,
  type RowChange
} from '@/lib/issues-model';
import { instancesQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';
import type { IssuesView } from '@/constants/settings';

/** After a background refresh was tried, the same list is not tried again for this long. */
const RETRY_GAP_MS = 30_000;
const OPTIONS_STALE_MS = 10 * 60_000;
const LINK_STALE_MS = 60_000;

/** Sample issues only exist in development builds, and only while the setting is on. */
export function useIssueFixtures() {
  const [on] = useSetting('issuesFixtures');
  return import.meta.env.DEV && on;
}

const FIXTURE_INSTANCE: Instance = {
  id: FIXTURE_INSTANCE_ID,
  kind: 'azure',
  baseUrl: 'https://dev.azure.com/example',
  version: '',
  username: 'sam.rivera@example.com',
  name: 'Sam Rivera',
  avatarUrl: null,
  caPath: null,
  pollFocusedSecs: 0,
  pollBackgroundSecs: 0
};

/** The connected accounts whose host has issues. Sample mode shows one made-up account instead. */
export function useIssueInstances() {
  const fixtures = useIssueFixtures();
  const { data: instances = [], isSuccess } = useQuery(instancesQuery);
  const real = instances.filter((instance) => hostOf(instance).issues);
  return { instances: fixtures ? [FIXTURE_INSTANCE] : real, loaded: isSuccess || fixtures };
}

/**
 * The one place that decides between the host and the sample data, so no screen calls `commands`
 * for issues. Every function has the shape of the command it stands in for.
 */
function api(fixtures: boolean) {
  if (fixtures) {
    return {
      list: (_instanceId: number, filter: IssueFilter) => fixtureList(filter),
      refresh: (_instanceId: number, filter: IssueFilter) => fixtureRefreshList(filter),
      get: (_instanceId: number, id: number) => fixtureGet(id),
      refreshDetail: (_instanceId: number, id: number) => fixtureRefreshDetail(id),
      update: (_instanceId: number, id: number, patch: IssuePatch) => fixtureUpdate(id, patch),
      comment: (_instanceId: number, id: number, body: string) => fixtureComment(id, body),
      editComment: (_instanceId: number, id: number, commentId: string, body: string) =>
        fixtureEditComment(id, commentId, body),
      deleteComment: (_instanceId: number, id: number, commentId: string) =>
        fixtureDeleteComment(id, commentId),
      upload: (_instanceId: number, fileName: string) => fixtureUpload(fileName),
      create: (_instanceId: number, issue: NewIssue) => fixtureCreate(issue),
      options: () => fixtureOptions(),
      requestIssues: (_instanceId: number, projectId: number, iid: number) =>
        fixtureRequestIssues(projectId, iid),
      suggestions: (_instanceId: number, projectId: number, iid: number) =>
        fixtureSuggestions(projectId, iid),
      link: (_instanceId: number, projectId: number, iid: number, issueId: number) =>
        fixtureLinkRequest(projectId, iid, issueId),
      unlink: (_instanceId: number, projectId: number, iid: number, issueId: number) =>
        fixtureUnlinkRequest(projectId, iid, issueId)
    };
  }
  return {
    list: commands.listIssues,
    refresh: commands.refreshIssues,
    get: commands.getIssue,
    refreshDetail: commands.refreshIssue,
    update: commands.updateIssue,
    comment: commands.addIssueComment,
    editComment: commands.editIssueComment,
    deleteComment: commands.deleteIssueComment,
    upload: (instanceId: number, fileName: string, data: string, issueId: number | null) =>
      commands.uploadIssueAttachment(instanceId, fileName, data, issueId),
    create: commands.createIssue,
    options: commands.listIssueOptions,
    requestIssues: commands.listRequestIssues,
    suggestions: commands.suggestRequestIssues,
    link: commands.linkIssueToRequest,
    unlink: commands.unlinkIssueFromRequest
  };
}

// ---- lists: saved first, read again in the background ----

// A saved list never changes on its own, so the query keeps it for good. The host is asked only by
// `refreshList`, which the screen calls when the saved copy is old or the user presses Refresh.
export const issueListQuery = (fixtures: boolean, instanceId: number, filter: IssueFilter) =>
  queryOptions({
    queryKey: queryKeys.issueList(fixtures, instanceId, filter),
    queryFn: () => api(fixtures).list(instanceId, filter),
    staleTime: Infinity,
    refetchOnWindowFocus: false
  });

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

/** The text of a failed command. A host that cannot do issues yet has its own message. */
export const UNSUPPORTED = /cannot do that yet/i;

export function isUnsupported(error: unknown) {
  return UNSUPPORTED.test(describeError(error));
}

const inFlight = new Map<string, Promise<unknown>>();
const lastTried = new Map<string, number>();

/** Run a refresh once at a time per key, and remember when it was tried. */
function once<T>(key: string, run: () => Promise<T>): Promise<T> {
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
const isDue = (key: string, fetchedAt: number | null) =>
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
  const targets = useMemo(
    () => instances.filter((instance) => focus === 0 || instance.id === focus),
    [instances, focus]
  );
  const base = useMemo(() => baseFilter(scope, includeClosed), [scope, includeClosed]);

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

  // ---- refresh ----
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

  // ---- load more ----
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

// ---- one issue ----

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

/** Run a change on every copy of one issue the cache holds, in lists and in its own page. */
function patchCaches(
  client: QueryClient,
  issue: Pick<Issue, 'instanceId' | 'id'>,
  change: (issue: Issue) => Issue
) {
  const same = (other: Pick<Issue, 'instanceId' | 'id'>) => issueKey(other) === issueKey(issue);
  client.setQueriesData<IssuePage>(
    { queryKey: [...queryKeys.issues, 'list'] },
    (old) => old && { ...old, issues: old.issues.map((row) => (same(row) ? change(row) : row)) }
  );
  client.setQueriesData<IssueDetail>({ queryKey: [...queryKeys.issues, 'detail'] }, (old) =>
    old
      ? {
          ...old,
          issue: same(old.issue) ? change(old.issue) : old.issue,
          children: old.children.map((row) => (same(row) ? change(row) : row)),
          parent: old.parent && same(old.parent) ? change(old.parent) : old.parent
        }
      : old
  );
}

type UpdateVariables = { issue: Issue; patch: IssuePatch; change: RowChange };

/**
 * Changes to issues. A change shows on the row at once and is taken back with an error when the
 * host refuses it. Each issue is rolled back on its own, so a bulk change that half fails keeps
 * the part that worked.
 */
export function useIssueActions() {
  const client = useQueryClient();
  const fixtures = useIssueFixtures();
  const { showError } = useShellActions();
  const detailKey = (issue: Pick<Issue, 'instanceId' | 'id'>) =>
    queryKeys.issueDetail(fixtures, issue.instanceId, issue.id);

  const update = useMutation({
    mutationFn: ({ issue, patch }: UpdateVariables) =>
      api(fixtures).update(issue.instanceId, issue.id, patch),
    onMutate: async ({ issue, patch, change }) => {
      await client.cancelQueries({ queryKey: queryKeys.issues });
      patchCaches(client, issue, (row) => applyChange(row, change));
      if (patch.description !== undefined && patch.description !== null) {
        const description = patch.description;
        client.setQueriesData<IssueDetail>({ queryKey: [...queryKeys.issues, 'detail'] }, (old) =>
          old && issueKey(old.issue) === issueKey(issue) ? { ...old, description } : old
        );
      }
    },
    onError: (error, { issue }) => {
      patchCaches(client, issue, () => issue);
      // The description is not on the row, so the page asks again for the saved text.
      void client.invalidateQueries({ queryKey: [...queryKeys.issues, 'detail'] });
      showError(COPY.issues.errors.update, describeError(error));
    },
    onSuccess: (detail, { issue }) => {
      client.setQueryData(detailKey(issue), detail);
      patchCaches(client, issue, () => detail.issue);
    }
  });

  const withComments = (
    issue: Pick<Issue, 'instanceId' | 'id'>,
    change: (comments: IssueComment[]) => IssueComment[]
  ) => {
    client.setQueryData<IssueDetail>(detailKey(issue), (old) => {
      if (!old) return old;
      const comments = change(old.comments);
      return { ...old, comments, issue: { ...old.issue, commentCount: comments.length } };
    });
    patchCaches(client, issue, (row) => {
      const count = client.getQueryData<IssueDetail>(detailKey(issue))?.comments.length;
      return count === undefined ? row : { ...row, commentCount: count };
    });
  };

  const comment = useMutation({
    mutationFn: ({ issue, body }: { issue: Pick<Issue, 'instanceId' | 'id'>; body: string }) =>
      api(fixtures).comment(issue.instanceId, issue.id, body),
    onSuccess: (created: IssueComment, { issue }) =>
      withComments(issue, (comments) => [...comments, created]),
    onError: (error) => showError(COPY.issues.errors.comment, describeError(error))
  });

  const editComment = useMutation({
    mutationFn: ({
      issue,
      commentId,
      body
    }: {
      issue: Pick<Issue, 'instanceId' | 'id'>;
      commentId: string;
      body: string;
    }) => api(fixtures).editComment(issue.instanceId, issue.id, commentId, body),
    onSuccess: (changed: IssueComment, { issue }) =>
      withComments(issue, (comments) =>
        comments.map((item) => (item.id === changed.id ? changed : item))
      ),
    onError: (error) => showError(COPY.issues.errors.editComment, describeError(error))
  });

  const deleteComment = useMutation({
    mutationFn: ({
      issue,
      commentId
    }: {
      issue: Pick<Issue, 'instanceId' | 'id'>;
      commentId: string;
    }) => api(fixtures).deleteComment(issue.instanceId, issue.id, commentId),
    onSuccess: (_done, { issue, commentId }) =>
      withComments(issue, (comments) => comments.filter((item) => item.id !== commentId)),
    onError: (error) => showError(COPY.issues.errors.deleteComment, describeError(error))
  });

  const create = useMutation({
    mutationFn: ({ instanceId, issue }: { instanceId: number; issue: NewIssue }) =>
      api(fixtures).create(instanceId, issue),
    onSuccess: () => client.invalidateQueries({ queryKey: [...queryKeys.issues, 'list'] }),
    onError: (error) => showError(COPY.issues.create.failed, describeError(error))
  });

  return { update, comment, editComment, deleteComment, create };
}

/**
 * The upload for an issue editor: the file goes to the organisation's attachment store, and with an
 * issue number it is attached to that issue too. The editor puts the returned markdown in the text.
 */
export function useIssueUpload(instanceId: number, issueId: number | null) {
  const fixtures = useIssueFixtures();
  return useCallback(
    (fileName: string, data: string) =>
      (api(fixtures).upload as (...args: unknown[]) => Promise<{ markdown: string }>)(
        instanceId,
        fileName,
        data,
        issueId
      ),
    [fixtures, instanceId, issueId]
  );
}

// ---- links between requests and issues ----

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

export const requestSuggestionsQuery = (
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
    mutationFn: (vars: LinkVariables) =>
      (linking ? api(fixtures).link : api(fixtures).unlink)(
        vars.instanceId,
        vars.projectId,
        vars.iid,
        vars.issueId
      ),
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
