import { useMemo } from 'react';

import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient
} from '@tanstack/react-query';

import { mrKeyOf } from '@/lib/keys';
import type { NewPersonalItem, PersonalItem, PersonalPatch } from '@/lib/bindings.gen';
import { hostOf } from '@/lib/hosts';
import { commands } from '@/lib/ipc';
import { mentionedWorkItems } from '@/lib/issues-model';
import { requestIssuesQuery } from '@/lib/issues-queries/requests';
import { useIssueFixtures } from '@/lib/issues-queries/core';
import {
  EMPTY_FACTS,
  resolveScopes,
  scopeId,
  uniqueIds,
  type Facts,
  type Place,
  type RequestFact,
  type Scope,
  type ScopeRef
} from '@/lib/personal-model';
import { inboxQuery, instancesQuery } from '@/lib/queries';
import { branchWorkItemIds } from '@/lib/work-items';

/** Notes and todos live in SQLite behind a few commands. Every list reads from this one prefix. */
const personalKeys = {
  all: ['personal'] as const,
  list: (scopes: Scope[]) => ['personal', 'list', scopes.map(scopeId).sort().join(',')] as const,
  todos: (includeDone: boolean) => ['personal', 'todos', includeDone] as const,
  count: ['personal', 'count'] as const,
  search: (query: string) => ['personal', 'search', query] as const
};

/** The items of several places at once. */
export function usePersonalItems(scopes: Scope[], enabled = true) {
  return useQuery({
    queryKey: personalKeys.list(scopes),
    queryFn: () => commands.personalList(scopes),
    enabled: enabled && scopes.length > 0,
    staleTime: 60_000
  });
}

export function usePersonalTodos(includeDone: boolean) {
  return useQuery({
    queryKey: personalKeys.todos(includeDone),
    queryFn: () => commands.personalListTodos(includeDone),
    staleTime: 60_000
  });
}

/** How many todos are open, for the sidebar badge. */
export function useOpenTodoCount() {
  const { data } = useQuery({
    queryKey: personalKeys.count,
    queryFn: () => commands.personalOpenCount(),
    staleTime: 60_000
  });
  return data ?? 0;
}

export function usePersonalSearch(query: string) {
  const text = query.trim();
  return useQuery({
    queryKey: personalKeys.search(text),
    queryFn: () => commands.personalSearch(text),
    enabled: text.length >= 2,
    staleTime: 10_000
  });
}

/** A patch with the fields left out filled in as the commands want them. */
export const patchOf = (patch: Partial<PersonalPatch>): PersonalPatch => ({
  body: null,
  done: null,
  due: null,
  pinned: null,
  scope: null,
  scopeLabel: null,
  repoId: null,
  ...patch
});

/** Change every cached list that holds this item, so a tick or a reorder shows before the save ends. */
function patchCached(queryClient: QueryClient, change: (items: PersonalItem[]) => PersonalItem[]) {
  queryClient.setQueriesData<PersonalItem[]>({ queryKey: ['personal'] }, (old) =>
    Array.isArray(old) ? change(old) : old
  );
}

/** Create, change, delete and reorder. Each refreshes every list when it ends. */
export function usePersonalActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: personalKeys.all });
  const create = useMutation({
    mutationFn: (item: NewPersonalItem) => commands.personalCreate(item),
    onSuccess: refresh
  });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: Partial<PersonalPatch> }) =>
      commands.personalUpdate(id, patchOf(patch)),
    onMutate: ({ id, patch }) => {
      patchCached(queryClient, (items) =>
        items.map((item) =>
          item.id === id
            ? {
                ...item,
                body: patch.body ?? item.body,
                done: patch.done ?? item.done,
                due: patch.due === undefined || patch.due === null ? item.due : patch.due || null,
                pinned: patch.pinned ?? item.pinned
              }
            : item
        )
      );
    },
    onSettled: refresh
  });
  const remove = useMutation({
    mutationFn: (id: number) => commands.personalDelete(id),
    onMutate: (id) => patchCached(queryClient, (items) => items.filter((item) => item.id !== id)),
    onSettled: refresh
  });
  const reorder = useMutation({
    mutationFn: (ids: number[]) => commands.personalReorder(ids),
    onMutate: (ids) =>
      patchCached(queryClient, (items) =>
        items.map((item) =>
          ids.includes(item.id) ? { ...item, position: ids.indexOf(item.id) } : item
        )
      ),
    onSettled: refresh
  });
  return { create, update, remove, reorder };
}

type PlaceOptions = {
  /** Words that name work items, such as the description of the request on the page. */
  text?: string;
  /** For a branch place: the work item numbers its name holds, when the host has work items. */
  branchIds?: number[];
  /** For a request page: what the page knows of the request, in case the inbox does not hold it. */
  self?: { projectPath: string; sourceBranch: string; title: string };
  /** For an issue page: the requests the host lists as linked to it. */
  issueRequests?: Facts['issueRequests'];
};

/**
 * Every place that relates to `place`: the place itself first, then the branch, requests and
 * issues linked to it. It reads the cached inbox and the link queries the pages already run.
 */
export function usePersonalScopes(place: Place | null, options: PlaceOptions = {}): ScopeRef[] {
  const { data: inbox = [] } = useQuery(inboxQuery);
  const { data: instances = [] } = useQuery(instancesQuery);
  const fixtures = useIssueFixtures();
  const { text = '', self, issueRequests = EMPTY_FACTS.issueRequests, branchIds } = options;

  // Only a host with work items can name one, so `#12` on GitHub is not taken for an issue here.
  const requests = useMemo<RequestFact[]>(
    () =>
      inbox.map((row) => {
        const canName =
          fixtures || hostOf(instances.find((item) => item.id === row.instanceId)).issues;
        return {
          instanceId: row.instanceId,
          projectId: row.projectId,
          iid: row.iid,
          projectPath: row.projectPath,
          sourceBranch: row.sourceBranch,
          workItemIds: canName
            ? uniqueIds(branchWorkItemIds(row.sourceBranch), mentionedWorkItems(row.title))
            : []
        };
      }),
    [inbox, instances, fixtures]
  );
  // The request on the page may be missing from the inbox. Its own text names work items too.
  const known = useMemo(() => {
    if (place?.kind !== 'request' || !self) return requests;
    const same = (fact: RequestFact) =>
      fact.instanceId === place.instanceId &&
      fact.projectId === place.projectId &&
      fact.iid === place.iid;
    const canName =
      fixtures || hostOf(instances.find((item) => item.id === place.instanceId)).issues;
    const own: RequestFact = {
      instanceId: place.instanceId,
      projectId: place.projectId,
      iid: place.iid,
      projectPath: self.projectPath,
      sourceBranch: self.sourceBranch,
      workItemIds: canName
        ? uniqueIds(
            branchWorkItemIds(self.sourceBranch),
            mentionedWorkItems(`${self.title}
${text}`)
          )
        : []
    };
    return [...requests.filter((fact) => !same(fact)), own];
  }, [requests, place, self, text, instances, fixtures]);

  const base = useMemo(
    () =>
      place
        ? resolveScopes(place, {
            ...EMPTY_FACTS,
            requests: known,
            issueRequests,
            branchWorkItemIds: branchIds
          })
        : [],
    [place, known, issueRequests, branchIds]
  );
  // Links on the host are read for the requests that already relate, and only where the host has
  // work items. These queries are the ones the request pages run, so the answers are cached.
  const candidates = useMemo(
    () =>
      base
        .filter((ref) => ref.kind === 'request')
        .map((ref) => ref.key.split(':').map(Number))
        .filter(([instanceId]) => {
          const instance = instances.find((item) => item.id === instanceId);
          return fixtures || hostOf(instance).issues;
        }),
    [base, instances, fixtures]
  );
  const linked = useQueries({
    queries: candidates.map(([instanceId, projectId, iid]) => ({
      ...requestIssuesQuery(fixtures, instanceId, projectId, iid)
    }))
  });
  // `linked` is a new array each render. Its answers change when these times do.
  const linkedStamp = linked.map((query) => query.dataUpdatedAt).join(',');
  const linkedIssues = useMemo(() => {
    const out: Facts['linkedIssues'] = {};
    candidates.forEach(([instanceId, projectId, iid], index) => {
      const data = linked[index]?.data;
      if (data) out[mrKeyOf({ instanceId, projectId, iid })] = data.map((issue) => issue.id);
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, linkedStamp]);

  return useMemo(
    () =>
      place
        ? resolveScopes(place, {
            requests: known,
            linkedIssues,
            issueRequests,
            branchWorkItemIds: branchIds
          })
        : [],
    [place, known, linkedIssues, issueRequests, branchIds]
  );
}
