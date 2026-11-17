import { queryOptions } from '@tanstack/react-query';

import { commands } from './ipc';
import { queryKeys } from './query-keys';

const VOLATILE_MS = 3000;

export const settingsQuery = queryOptions({
  queryKey: queryKeys.settings,
  queryFn: () => commands.getSettings(),
  staleTime: Infinity
});

export const localReposQuery = queryOptions({
  queryKey: queryKeys.localRepos,
  queryFn: () => commands.listLocalRepos()
});

// One command reads status, unpushed commits and branches together. Each view below selects a part.
const overviewQuery = (repoId: number) =>
  queryOptions({
    queryKey: queryKeys.overview(repoId),
    queryFn: () => commands.getRepoOverview(repoId),
    // The working tree changes outside Kensa, so this goes stale fast and checks on focus.
    staleTime: VOLATILE_MS,
    refetchOnWindowFocus: true
  });

export const prefetchOverview = overviewQuery;

export const statusQuery = (repoId: number) =>
  queryOptions({ ...overviewQuery(repoId), select: (overview) => overview.status });

export const unpushedQuery = (repoId: number) =>
  queryOptions({ ...overviewQuery(repoId), select: (overview) => overview.unpushed });

export const branchesQuery = (repoId: number) =>
  queryOptions({ ...overviewQuery(repoId), select: (overview) => overview.branches });

export const graphQuery = (repoId: number) =>
  queryOptions({
    queryKey: queryKeys.graph(repoId),
    queryFn: () => commands.getGraph(repoId),
    staleTime: VOLATILE_MS,
    refetchOnWindowFocus: true
  });

export const contributorsQuery = (repoId: number) =>
  queryOptions({
    queryKey: queryKeys.contributors(repoId),
    queryFn: () => commands.listContributors(repoId),
    staleTime: 5 * 60_000
  });

// A commit never changes, so its diff stays fresh for good.
export const commitDetailQuery = (repoId: number, sha: string) =>
  queryOptions({
    queryKey: queryKeys.commit(repoId, sha),
    queryFn: () => commands.getCommitDetail(repoId, sha),
    staleTime: Infinity
  });

export const changesPatchQuery = (repoId: number, staged: boolean) =>
  queryOptions({
    queryKey: queryKeys.changesPatch(repoId, staged),
    queryFn: () => commands.getChangesPatch(repoId, staged),
    staleTime: VOLATILE_MS,
    refetchOnWindowFocus: true
  });

// The core emits `dev:log` for each new line, so this never polls.
export const devLogsQuery = queryOptions({
  queryKey: queryKeys.devLogs,
  queryFn: () => commands.getDevLogs(),
  staleTime: Infinity
});

export const instancesQuery = queryOptions({
  queryKey: queryKeys.instances,
  queryFn: () => commands.listInstances()
});
