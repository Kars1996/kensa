export const queryKeys = {
  settings: ['settings'] as const,
  instances: ['instances'] as const,
  localRepos: ['local-repos'] as const,
  devLogs: ['dev-logs'] as const,
  // Every key below starts with the repo key, so one invalidation refreshes them all.
  repo: (repoId: number) => ['repo', repoId] as const,
  // Status, unpushed commits and branches come from one command, so they share one key.
  graph: (repoId: number) => ['repo', repoId, 'graph'] as const,
  overview: (repoId: number) => ['repo', repoId, 'overview'] as const,
  contributors: (repoId: number) => ['repo', repoId, 'contributors'] as const,
  commit: (repoId: number, sha: string) => ['repo', repoId, 'commit', sha] as const,
  changesPatch: (repoId: number, staged: boolean) =>
    ['repo', repoId, 'changes-patch', staged ? 'staged' : 'unstaged'] as const
};
