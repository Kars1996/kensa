import { queryOptions } from '@tanstack/react-query';

import { commands } from '@/lib/ipc';

/** What the create dialog reads. The repo and its remote are read from disk, so these cost no host call. */
export const prContextQuery = (repoId: number) =>
  queryOptions({
    queryKey: ['pr-context', repoId],
    queryFn: () => commands.getPrContext(repoId),
    staleTime: 60_000,
    retry: false
  });

export const prTemplatesQuery = (repoId: number) =>
  queryOptions({
    queryKey: ['pr-templates', repoId],
    queryFn: () => commands.getPrTemplates(repoId),
    staleTime: 30_000
  });

/** The commits and changes between two branches, from the clone. */
export const prRangeQuery = (repoId: number, base: string, head: string) =>
  queryOptions({
    queryKey: ['pr-range', repoId, base, head],
    queryFn: () => commands.getBranchRange(repoId, base, head),
    staleTime: 15_000
  });

export const prBranchesQuery = (repoId: number, query: string) =>
  queryOptions({
    queryKey: ['pr-branches', repoId, query],
    queryFn: () => commands.listRemoteBranches(repoId, query),
    staleTime: 30_000
  });

export const prPeopleQuery = (instanceId: number, project: string, query: string) =>
  queryOptions({
    queryKey: ['pr-people', instanceId, project, query],
    queryFn: () => commands.searchRequestPeople(instanceId, project, query),
    staleTime: 60_000
  });

export const prLabelsQuery = (instanceId: number, project: string) =>
  queryOptions({
    queryKey: ['pr-labels', instanceId, project],
    queryFn: () => commands.listRequestLabels(instanceId, project),
    staleTime: 5 * 60_000
  });
