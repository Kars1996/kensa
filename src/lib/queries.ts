import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';

import type { LogFilter } from './bindings.gen';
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

/** The hooks and checks a repo runs on commit and push. They change rarely. */
export const hooksQuery = (repoId: number) =>
  queryOptions({
    queryKey: ['repo', repoId, 'hooks'] as const,
    queryFn: () => commands.getRepoHooks(repoId),
    staleTime: 30_000
  });

export const statusQuery = (repoId: number) =>
  queryOptions({ ...overviewQuery(repoId), select: (overview) => overview.status });

export const unpushedQuery = (repoId: number) =>
  queryOptions({ ...overviewQuery(repoId), select: (overview) => overview.unpushed });

export const branchesQuery = (repoId: number) =>
  queryOptions({ ...overviewQuery(repoId), select: (overview) => overview.branches });

export const logQuery = (repoId: number, limit = 200, filter: LogFilter | null = null) =>
  queryOptions({
    queryKey: queryKeys.graph(repoId, limit, filter),
    queryFn: () => commands.getLog(repoId, 0, limit, filter),
    staleTime: VOLATILE_MS,
    refetchOnWindowFocus: true
  });

export const branchStatsQuery = (repoId: number, limit: number, includeRemote: boolean) =>
  queryOptions({
    queryKey: queryKeys.branchStats(repoId, limit, includeRemote),
    queryFn: () => commands.getBranchStats(repoId, limit, includeRemote, false),
    staleTime: VOLATILE_MS,
    placeholderData: keepPreviousData
  });

// The key holds the tip, so a branch that moved is read again. Hashes in the answer never change.
export const branchDiffQuery = (repoId: number, branch: string, base: string, tip: string) =>
  queryOptions({
    queryKey: queryKeys.branchDiff(repoId, branch, base, tip),
    queryFn: () => commands.getBranchDiff(repoId, branch, base),
    staleTime: Infinity
  });

export const contributorsQuery = (repoId: number) =>
  queryOptions({
    queryKey: queryKeys.contributors(repoId),
    queryFn: () => commands.listContributors(repoId),
    staleTime: 5 * 60_000
  });

/** The history, a page at a time, so a huge repo never loads whole. `pageParam` is the skip. */
export const logPagesQuery = (
  repoId: number,
  filter: LogFilter | null,
  pageSize: number,
  maxPages: number
) =>
  infiniteQueryOptions({
    // Starts with the graph key, so a commit or a fetch refreshes the pages too.
    queryKey: [...queryKeys.graph(repoId), 'pages', filter] as const,
    queryFn: ({ pageParam }) => commands.getLog(repoId, pageParam, pageSize, filter),
    initialPageParam: 0,
    getNextPageParam: (last, _all, param) => (last.hasMore ? param + pageSize : undefined),
    getPreviousPageParam: (_first, _all, param) => (param > 0 ? param - pageSize : undefined),
    // Older pages leave memory as you scroll on, and are read again when you scroll back.
    maxPages,
    staleTime: VOLATILE_MS,
    refetchOnWindowFocus: true
  });

// A commit never changes, so its diff stays fresh for good.
export const commitDetailQuery = (repoId: number, sha: string) =>
  queryOptions({
    queryKey: queryKeys.commit(repoId, sha),
    queryFn: () => commands.getCommitDetail(repoId, sha),
    staleTime: Infinity
  });

// The answers below describe the repo as it is now, so they are asked again every time.
const FRESH = { staleTime: 0, gcTime: 0 } as const;

export const commitStateQuery = (repoId: number, sha: string) =>
  queryOptions({
    queryKey: [...queryKeys.repo(repoId), 'commit-state', sha],
    queryFn: () => commands.getCommitState(repoId, sha),
    ...FRESH
  });

export const revertPreviewQuery = (repoId: number, sha: string) =>
  queryOptions({
    queryKey: [...queryKeys.repo(repoId), 'revert-preview', sha],
    queryFn: () => commands.getRevertPreview(repoId, sha),
    ...FRESH
  });

export const resetPreviewQuery = (repoId: number, sha: string) =>
  queryOptions({
    queryKey: [...queryKeys.repo(repoId), 'reset-preview', sha],
    queryFn: () => commands.getResetPreview(repoId, sha),
    ...FRESH
  });

export const comparePatchQuery = (repoId: number, sha: string) =>
  queryOptions({
    queryKey: [...queryKeys.repo(repoId), 'compare', sha],
    queryFn: () => commands.getComparePatch(repoId, sha),
    ...FRESH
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

// The core emits `dev:network` for each request, so this never polls.
export const networkLogQuery = queryOptions({
  queryKey: queryKeys.networkLog,
  queryFn: () => commands.getNetworkLog(),
  staleTime: Infinity
});

// The saved merge requests answer at once. `useInboxSync` refreshes them from GitLab.
export const inboxQuery = queryOptions({
  queryKey: queryKeys.inbox,
  queryFn: () => commands.getInbox(),
  staleTime: Infinity
});

export const mergeRequestQuery = (instanceId: number, projectId: number, iid: number) =>
  queryOptions({
    queryKey: queryKeys.mergeRequest(instanceId, projectId, iid),
    queryFn: () => commands.getMergeRequest(instanceId, projectId, iid),
    staleTime: 60_000
  });

// A patch is cached by its head commit, so it never goes stale.
export const mergeRequestPatchQuery = (
  instanceId: number,
  projectId: number,
  iid: number,
  headSha: string
) =>
  queryOptions({
    queryKey: queryKeys.mergeRequestPatch(instanceId, projectId, iid, headSha),
    queryFn: () => commands.getMergeRequestPatch(instanceId, projectId, iid, headSha),
    staleTime: Infinity
  });

export const mergeRequestCommitsQuery = (instanceId: number, projectId: number, iid: number) =>
  queryOptions({
    queryKey: queryKeys.mergeRequestCommits(instanceId, projectId, iid),
    queryFn: () => commands.getMergeRequestCommits(instanceId, projectId, iid),
    staleTime: 60_000
  });

// Jobs change while a pipeline runs, so this one is short-lived.
export const mergeRequestPipelineQuery = (instanceId: number, projectId: number, iid: number) =>
  queryOptions({
    queryKey: queryKeys.mergeRequestPipeline(instanceId, projectId, iid),
    queryFn: () => commands.getMergeRequestPipeline(instanceId, projectId, iid),
    staleTime: 15_000
  });

export const mergeRequestVersionsQuery = (instanceId: number, projectId: number, iid: number) =>
  queryOptions({
    queryKey: queryKeys.mergeRequestVersions(instanceId, projectId, iid),
    queryFn: () => commands.getMergeRequestVersions(instanceId, projectId, iid),
    staleTime: 60_000
  });

// The changes between two commits, or of one commit when `from` is empty. They never go stale.
export const rangePatchQuery = (instanceId: number, projectId: number, from: string, to: string) =>
  queryOptions({
    queryKey: queryKeys.rangePatch(instanceId, projectId, from, to),
    queryFn: () => commands.getRangePatch(instanceId, projectId, from, to),
    staleTime: Infinity
  });

// Bytes the local cache holds. Git and network events invalidate it, so it never polls.
export const cacheSizeQuery = queryOptions({
  queryKey: queryKeys.cacheSize,
  queryFn: () => commands.getCacheSize(),
  staleTime: Infinity
});

// Merged and closed merge requests load live. They change rarely, so a minute is fresh enough.
export const pastMergeRequestsQuery = (state: 'merged' | 'closed') =>
  queryOptions({
    queryKey: queryKeys.pastMergeRequests(state),
    queryFn: () => commands.getPastMergeRequests(state),
    staleTime: 60_000
  });

export const milestonesQuery = (instanceId: number, projectId: number) =>
  queryOptions({
    queryKey: queryKeys.milestones(instanceId, projectId),
    queryFn: () => commands.listMilestones(instanceId, projectId),
    staleTime: 5 * 60_000
  });

export const discussionsQuery = (instanceId: number, projectId: number, iid: number) =>
  queryOptions({
    queryKey: queryKeys.discussions(instanceId, projectId, iid),
    queryFn: () => commands.getDiscussions(instanceId, projectId, iid),
    staleTime: 30_000
  });

export const draftsQuery = (instanceId: number, projectId: number, iid: number) =>
  queryOptions({
    queryKey: queryKeys.drafts(instanceId, projectId, iid),
    queryFn: () => commands.getDraftNotes(instanceId, projectId, iid),
    staleTime: 30_000
  });
