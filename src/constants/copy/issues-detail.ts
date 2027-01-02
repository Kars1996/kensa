export const ISSUES_DETAIL_COPY = {
  row: {
    open: 'Open',
    status: 'Set status…',
    assignee: 'Assign…',
    priority: 'Set priority…',
    labels: 'Set labels…',
    kind: 'Change type…',
    edit: 'Rename',
    delete: 'Delete…',
    select: 'Select',
    unselect: 'Unselect',
    web: 'Open on the web',
    copyLink: 'Copy link',
    copyKey: 'Copy number',
    copyTitle: 'Copy title',
    peek: 'Peek',
    comments: (count: number) => (count === 1 ? '1 comment' : `${count} comments`),
    subIssues: (done: number, total: number) => `${done} of ${total} sub-issues done`
  },
  peek: {
    label: 'Issue preview',
    close: 'Close preview',
    open: 'Open issue',
    description: 'Description',
    noDescription: 'No description.',
    activity: 'Latest activity',
    noActivity: 'No activity yet.',
    loading: 'Loading…',
    failed: 'Could not load the preview.'
  },
  pickers: {
    status: 'Set status',
    assignee: 'Assign to',
    priority: 'Set priority',
    labels: 'Set labels',
    iteration: 'Set iteration',
    filter: (label: string) => `Filter by ${label.toLowerCase()}…`,
    none: 'Nothing matches',
    unassigned: 'Unassigned',
    noIteration: 'No iteration',
    loading: 'Loading…',
    applyTo: (count: number) => `${count} issues`
  },
  states: {
    loading: 'Loading issues',
    emptyAssignedTitle: 'Nothing assigned to you',
    emptyAssignedBody: 'When an issue is assigned to you it shows up here.',
    emptyTitle: 'No issues here yet',
    emptyBody: 'Create one, or change which issues the list shows.',
    noMatchTitle: 'No issues match these filters',
    clearFilters: 'Clear filters',
    create: 'Create issue',
    noHostTitle: 'Issues need an Azure DevOps account',
    noHostBody:
      'Connect an Azure DevOps organisation to read and edit its work items here. GitLab and GitHub issues are not supported yet.',
    connect: 'Connect an account',
    errorTitle: 'Could not load the issues',
    unsupported: (host: string) => `${host} does not support issues in Kensa yet.`,
    retry: 'Retry',
    cached: 'Showing the last saved list',
    cachedFailed: (host: string) => `${host} did not answer. Showing the last saved list.`,
    partial: (host: string) => `Could not reach ${host}. Its issues are missing from the list.`,
    useFixtures: 'Use sample issues',
    fixturesOn: 'Showing sample issues',
    fixturesOff: 'Use the real list',
    mixedProjects: 'Sprints are set per project. Select issues of one project to change them.'
  },
  detail: {
    loading: 'Loading…',
    notFound: 'This issue could not be found',
    notFoundBody: 'It may have been deleted, or you may no longer have access to it.',
    editTitle: 'Rename issue',
    titleHint: 'Double-click to rename',
    description: 'Description',
    noDescription: 'No description yet. Add one to give the issue some context.',
    addText: (name: string) => `Add ${name.toLowerCase()}`,
    edit: 'Edit',
    save: 'Save',
    saving: 'Saving…',
    cancel: 'Cancel',
    properties: 'Properties',
    status: 'Status',
    priority: 'Priority',
    assignee: 'Assignee',
    labels: 'Labels',
    iteration: 'Iteration',
    project: 'Project',
    kind: 'Type',
    estimate: 'Estimate',
    parent: 'Parent',
    created: 'Created',
    updated: 'Updated',
    noLabels: 'No labels',
    noEstimate: 'No estimate',
    noIteration: 'No iteration',
    noParent: 'No parent',
    setEstimate: 'Set estimate',
    estimatePlaceholder: 'Points',
    clearEstimate: 'Clear estimate',
    setParent: 'Set parent',
    clearParent: 'Remove parent',
    searchParent: 'Search issues',
    unassigned: 'Unassigned',
    partial: 'Some related items could not be loaded',
    retry: 'Retry',
    savedAt: (age: string) => `Showing the last saved copy · updated ${age} ago`,
    refreshFailed: 'Could not refresh. Showing the last saved copy.',
    commentActions: 'Comment actions',
    editComment: 'Edit',
    deleteComment: 'Delete',
    deleteCommentTitle: 'Delete this comment?',
    deleteCommentBody: 'The comment is removed from the work item. This cannot be undone.',
    saveComment: 'Save',
    attachFailed: 'Could not attach the file',
    subIssues: 'Sub-issues',
    subIssuesDone: (done: number, total: number) => `${done} of ${total} done`,
    requests: 'Pull requests',
    noRequests: 'No pull requests are linked',
    linkRequest: 'Link pull request',
    searchRequests: 'Search pull requests',
    noRequestsToLink: 'No other pull requests to link',
    noRequestsHere: 'No cached pull request matches.',
    inInbox: 'In your inbox',
    fromAzure: 'From Azure DevOps',
    searchAzure: (text: string) => `Search Azure DevOps for "${text}"`,
    lookUpAzure: (text: string) => `Look up ${text} on Azure DevOps`,
    searchingAzure: 'Searching Azure DevOps…',
    noAzureResults: 'Azure DevOps has no pull request for that.',
    unlinkRequest: 'Unlink pull request',
    commits: 'Commits',
    more: 'More actions',
    openOnWeb: 'Open on the web',
    copyLink: 'Copy link',
    copyKey: 'Copy number',
    copied: 'Copied',
    activity: 'Activity',
    comment: 'Comment',
    commentPlaceholder: 'Leave a comment',
    commentSend: 'Comment',
    commenting: 'Sending…',
    edited: 'edited',
    openedBy: (name: string, age: string) => `${name} opened this ${age} ago`,
    event: {
      state: (actor: string, from: string | null, to: string | null) =>
        from
          ? `${actor} moved this from ${from} to ${to ?? 'nothing'}`
          : `${actor} set the state to ${to ?? 'nothing'}`,
      assignee: (actor: string, from: string | null, to: string | null) =>
        to
          ? from
            ? `${actor} reassigned this from ${from} to ${to}`
            : `${actor} assigned this to ${to}`
          : `${actor} removed the assignee ${from ?? ''}`.trim(),
      priority: (actor: string, from: string, to: string) =>
        `${actor} changed priority from ${from} to ${to}`,
      title: (actor: string, from: string | null, to: string | null) =>
        from ? `${actor} renamed this from “${from}” to “${to ?? ''}”` : `${actor} renamed this`,
      iteration: (actor: string, from: string | null, to: string | null) =>
        to
          ? `${actor} moved this to ${to}`
          : `${actor} removed this from ${from ?? 'its iteration'}`,
      labels: (actor: string, added: string[], removed: string[]) => {
        const noun = (names: string[]) => (names.length === 1 ? 'label' : 'labels');
        const parts = [
          added.length > 0 ? `added ${noun(added)} ${added.join(', ')}` : '',
          removed.length > 0 ? `removed ${noun(removed)} ${removed.join(', ')}` : ''
        ].filter(Boolean);
        return `${actor} ${parts.join(' and ')}`;
      }
    },
    noActivity: 'Nothing has happened yet.',
    loadFailed: 'Could not load this issue',
    requestTitle: (title: string) => title
  }
} as const;
