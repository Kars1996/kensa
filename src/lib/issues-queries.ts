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
  IssuePatch,
  LinkedRequest,
  NewIssue
} from '@/lib/bindings.gen';
import { hostOf } from '@/lib/hosts';
import { commands, describeError } from '@/lib/ipc';
import {
  fixtureComment,
  fixtureCreate,
  fixtureGet,
  fixtureLinkRequest,
  fixtureList,
  fixtureOptions,
  fixtureRequestIssues,
  fixtureSuggestions,
  fixtureUnlinkRequest,
  fixtureUpdate,
  FIXTURE_INSTANCE_ID
} from '@/lib/issues-fixtures';
import { applyChange, issueKey, type IssueChange } from '@/lib/issues-model';
import { instancesQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

const LIST_STALE_MS = 60_000;
const OPTIONS_STALE_MS = 10 * 60_000;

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
      get: (_instanceId: number, id: number) => fixtureGet(id),
      update: (_instanceId: number, id: number, patch: IssuePatch) => fixtureUpdate(id, patch),
      comment: (_instanceId: number, id: number, body: string) => fixtureComment(id, body),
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
    get: commands.getIssue,
    update: commands.updateIssue,
    comment: commands.addIssueComment,
    create: commands.createIssue,
    options: commands.listIssueOptions,
    requestIssues: commands.listRequestIssues,
    suggestions: commands.suggestRequestIssues,
    link: commands.linkIssueToRequest,
    unlink: commands.unlinkIssueFromRequest
  };
}

export const issueListQuery = (fixtures: boolean, instanceId: number, filter: IssueFilter) =>
  queryOptions({
    queryKey: queryKeys.issueList(fixtures, instanceId, filter),
    queryFn: () => api(fixtures).list(instanceId, filter),
    staleTime: LIST_STALE_MS,
    refetchOnWindowFocus: true
  });

export const issueDetailQuery = (fixtures: boolean, instanceId: number, id: number) =>
  queryOptions({
    queryKey: queryKeys.issueDetail(fixtures, instanceId, id),
    queryFn: () => api(fixtures).get(instanceId, id),
    staleTime: LIST_STALE_MS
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

export function useIssueDetail(instanceId: number, id: number) {
  const fixtures = useIssueFixtures();
  return useQuery(issueDetailQuery(fixtures, instanceId, id));
}

/** The text of a failed command. A host that cannot do issues yet has its own message. */
export const UNSUPPORTED = /cannot do that yet/i;

export function isUnsupported(error: unknown) {
  return UNSUPPORTED.test(describeError(error));
}

type Combined = {
  issues: Issue[];
  pending: boolean;
  fetching: boolean;
  errors: unknown[];
  answered: number;
};

// Outside the hook so the same function is used every render and the result is only rebuilt when
// an answer changes.
const combineLists = (results: Array<UseQueryResult<Issue[], unknown>>): Combined => ({
  issues: results.flatMap((result) => result.data ?? []),
  pending:
    results.length === 0 || results.every((result) => result.data === undefined && !result.isError),
  fetching: results.some((result) => result.isFetching),
  errors: results.map((result) => (result.isError ? (result.error ?? true) : null)),
  answered: results.filter((result) => result.data !== undefined).length
});

/** Every account's list for one scope, put together. An account that fails keeps its last list. */
export function useIssueList(scope: string, includeClosed: boolean, focus: number) {
  const fixtures = useIssueFixtures();
  const { instances, loaded } = useIssueInstances();
  const client = useQueryClient();
  const targets = instances.filter((instance) => focus === 0 || instance.id === focus);
  const filter: IssueFilter = { scope, query: null, project: null, includeClosed };
  const combined = useQueries({
    queries: targets.map((instance) => issueListQuery(fixtures, instance.id, filter)),
    combine: combineLists
  });
  const failures = combined.errors.flatMap((error, index) =>
    error ? [{ instance: targets[index], error }] : []
  );
  const retry = () => client.invalidateQueries({ queryKey: [...queryKeys.issues, 'list'] });
  return { ...combined, failures, instances, targets, loaded, retry };
}

/** Run a change on every copy of one issue the cache holds, in lists and in its own page. */
function patchCaches(
  client: QueryClient,
  issue: Pick<Issue, 'instanceId' | 'id'>,
  change: (issue: Issue) => Issue
) {
  const same = (other: Pick<Issue, 'instanceId' | 'id'>) => issueKey(other) === issueKey(issue);
  client.setQueriesData<Issue[]>({ queryKey: [...queryKeys.issues, 'list'] }, (old) =>
    old?.map((row) => (same(row) ? change(row) : row))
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

export const EMPTY_PATCH: IssuePatch = {
  title: null,
  description: null,
  state: null,
  assigneeId: null,
  priority: null,
  labels: null,
  iteration: null
};

type UpdateVariables = { issue: Issue; patch: Partial<IssuePatch>; change: IssueChange };

/**
 * Changes to issues. A change shows on the row at once and is taken back with an error when the
 * host refuses it. Each issue is rolled back on its own, so a bulk change that half fails keeps
 * the part that worked.
 */
export function useIssueActions() {
  const client = useQueryClient();
  const fixtures = useIssueFixtures();
  const { showError } = useShellActions();

  const update = useMutation({
    mutationFn: ({ issue, patch }: UpdateVariables) =>
      api(fixtures).update(issue.instanceId, issue.id, { ...EMPTY_PATCH, ...patch }),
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
      client.setQueryData(queryKeys.issueDetail(fixtures, issue.instanceId, issue.id), detail);
      patchCaches(client, issue, () => detail.issue);
    }
  });

  const comment = useMutation({
    mutationFn: ({ issue, body }: { issue: Pick<Issue, 'instanceId' | 'id'>; body: string }) =>
      api(fixtures).comment(issue.instanceId, issue.id, body),
    onSuccess: (created: IssueComment, { issue }) => {
      client.setQueryData<IssueDetail>(
        queryKeys.issueDetail(fixtures, issue.instanceId, issue.id),
        (old) => old && { ...old, comments: [...old.comments, created] }
      );
    },
    onError: (error) => showError(COPY.issues.errors.comment, describeError(error))
  });

  const create = useMutation({
    mutationFn: ({ instanceId, issue }: { instanceId: number; issue: NewIssue }) =>
      api(fixtures).create(instanceId, issue),
    onSuccess: () => client.invalidateQueries({ queryKey: [...queryKeys.issues, 'list'] }),
    onError: (error) => showError(COPY.issues.create.failed, describeError(error))
  });

  return { update, comment, create };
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
    staleTime: LIST_STALE_MS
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
    staleTime: LIST_STALE_MS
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
  const base: IssueFilter = { scope: 'all', query: null, project: null, includeClosed: false };
  const mine = useQuery({
    ...issueListQuery(fixtures, instanceId, { ...base, scope: 'assigned' }),
    enabled
  });
  const recent = useQuery({
    ...issueListQuery(fixtures, instanceId, { ...base, scope: 'recent' }),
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
    mine: mine.data ?? [],
    recent: recent.data ?? [],
    found: found.data ?? [],
    exact: exact.data?.issue ?? null,
    searching: text !== '',
    pending: searching ? found.isPending : number ? exact.isPending : mine.isPending
  };
}
