export const queryKeys = {
  settings: ['settings'] as const,
  instances: ['instances'] as const,
  localRepos: ['local-repos'] as const,
  devLogs: ['dev-logs'] as const,
  networkLog: ['network-log'] as const,
  cacheSize: ['cache-size'] as const,
  inbox: ['inbox'] as const,
  issues: ['issues'] as const,
  /** The pull requests of issues whose state was read: a record by `instanceId:iid`. */
  issueRequests: (fixtures: boolean) => ['issues', 'requests', fixtures] as const,
  issueDeleted: (fixtures: boolean) => ['issues', 'deleted', fixtures] as const,
  issueList: (fixtures: boolean, instanceId: number, filter: unknown) =>
    ['issues', 'list', fixtures, instanceId, filter] as const,
  issueDetail: (fixtures: boolean, instanceId: number, id: number) =>
    ['issues', 'detail', fixtures, instanceId, id] as const,
  issueOptions: (fixtures: boolean, instanceId: number, project: string | null) =>
    ['issues', 'options', fixtures, instanceId, project] as const,
  savedQueries: (fixtures: boolean, instanceId: number, project: string | null) =>
    ['issues', 'queries', fixtures, instanceId, project] as const,
  requestIssues: (fixtures: boolean, instanceId: number, projectId: number, iid: number) =>
    ['issues', 'request', fixtures, instanceId, projectId, iid] as const,
  requestSuggestions: (fixtures: boolean, instanceId: number, projectId: number, iid: number) =>
    ['issues', 'suggestions', fixtures, instanceId, projectId, iid] as const,
  commitIssues: (
    fixtures: boolean,
    instanceId: number,
    project: string,
    repo: string,
    sha: string
  ) => ['issues', 'commit', fixtures, instanceId, project, repo, sha] as const,
  repoWorkItems: (repoId: number) => ['repo-work-items', repoId] as const,
  asset: (instanceId: number, projectId: number, url: string) =>
    ['asset', instanceId, projectId, url] as const,
  discussions: (instanceId: number, projectId: number, iid: number) =>
    ['merge-request', instanceId, projectId, iid, 'discussions'] as const,
  drafts: (instanceId: number, projectId: number, iid: number) =>
    ['merge-request', instanceId, projectId, iid, 'drafts'] as const,
  pastMergeRequests: (state: string) => ['past-merge-requests', state] as const,
  milestones: (instanceId: number, projectId: number) =>
    ['milestones', instanceId, projectId] as const,
  mergeRequest: (instanceId: number, projectId: number, iid: number) =>
    ['merge-request', instanceId, projectId, iid] as const,
  mergeRequestPatch: (instanceId: number, projectId: number, iid: number, sha: string) =>
    ['merge-request', instanceId, projectId, iid, 'patch', sha] as const,
  mergeRequestCommits: (instanceId: number, projectId: number, iid: number) =>
    ['merge-request', instanceId, projectId, iid, 'commits'] as const,
  mergeRequestVersions: (instanceId: number, projectId: number, iid: number) =>
    ['merge-request', instanceId, projectId, iid, 'versions'] as const,
  mergeRequestPipeline: (instanceId: number, projectId: number, iid: number) =>
    ['merge-request', instanceId, projectId, iid, 'pipeline'] as const,
  rangePatch: (instanceId: number, projectId: number, from: string, to: string) =>
    ['range-patch', instanceId, projectId, from, to] as const,
  // Every key below starts with the repo key, so one invalidation refreshes them all.
  repo: (repoId: number) => ['repo', repoId] as const,
  // Status, unpushed commits and branches come from one command, so they share one key.
  graph: (repoId: number, limit?: number, filter?: unknown) =>
    limit === undefined
      ? (['repo', repoId, 'graph'] as const)
      : (['repo', repoId, 'graph', limit, filter ?? null] as const),
  branchStats: (repoId: number, limit: number, includeRemote: boolean) =>
    ['repo', repoId, 'branch-stats', limit, includeRemote] as const,
  branchDiff: (repoId: number, branch: string, base: string, tip: string) =>
    ['repo', repoId, 'branch-diff', branch, base, tip] as const,
  overview: (repoId: number) => ['repo', repoId, 'overview'] as const,
  contributors: (repoId: number) => ['repo', repoId, 'contributors'] as const,
  commit: (repoId: number, sha: string) => ['repo', repoId, 'commit', sha] as const,
  changesPatch: (repoId: number, staged: boolean) =>
    ['repo', repoId, 'changes-patch', staged ? 'staged' : 'unstaged'] as const,
  lspStatus: (repoId: number | null, gitRef: string, path: string) =>
    ['lsp', 'status', repoId, gitRef, path] as const,
  lspHover: (
    repoId: number | null,
    gitRef: string,
    path: string,
    line: number,
    character: number
  ) => ['lsp', 'hover', repoId, gitRef, path, line, character] as const,
  lspSignature: (
    repoId: number | null,
    gitRef: string,
    path: string,
    line: number,
    character: number
  ) => ['lsp', 'signature', repoId, gitRef, path, line, character] as const,
  lspReferences: (
    repoId: number | null,
    gitRef: string,
    path: string,
    line: number,
    character: number
  ) => ['lsp', 'references', repoId, gitRef, path, line, character] as const,
  lspServers: ['lsp', 'servers'] as const
};
