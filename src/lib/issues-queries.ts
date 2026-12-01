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
  NewIssue
} from '@/lib/bindings.gen';
import { hostOf } from '@/lib/hosts';
import { commands, describeError } from '@/lib/ipc';
import {
  fixtureComment,
  fixtureCreate,
  fixtureGet,
  fixtureList,
  fixtureOptions,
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
      options: () => fixtureOptions()
    };
  }
  return {
    list: commands.listIssues,
    get: commands.getIssue,
    update: commands.updateIssue,
    comment: commands.addIssueComment,
    create: commands.createIssue,
    options: commands.listIssueOptions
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
