export const INBOX_COPY = {
  inbox: {
    title: 'Review requests',
    refresh: 'Refresh',
    refreshing: 'Refreshing…',
    notConnectedTitle: 'Connect a host to see your reviews',
    notConnectedBody:
      'Connect GitLab, GitHub or Azure DevOps with a personal access token to see the reviews waiting on you. The token stays in your system keychain.',
    connect: 'Connect a host',
    emptyTitle: 'Nothing is waiting on you',
    emptyBody: 'Nothing is waiting on you. New requests appear here within a minute.',
    groups: {
      review: 'Needs your review',
      assigned: 'Assigned to you',
      mine: 'Your merge requests'
    },
    reasons: {
      review: 'Asked you to review',
      assigned: 'Assigned to you',
      mine: 'Your merge request'
    },
    draft: 'Draft',
    conflicts: 'Has conflicts with its target branch',
    tabs: {
      needs: 'Needs me',
      waiting: 'Waiting on others',
      snoozed: 'Snoozed',
      mine: 'My merge requests',
      merged: 'Merged',
      closed: 'Closed'
    },
    menu: {
      open: 'Open',
      web: 'Open on the web',
      copyLink: 'Copy link',
      copyTitle: 'Copy title'
    },
    snooze: 'Snooze until morning',
    noFlags: 'None',
    flaggedFiles: (count: number) => `${count} flagged`,
    filesChanged: (count: number) => `${count} ${count === 1 ? 'file' : 'files'} changed`,
    snoozedFooter: (count: number) => `${count} snoozed until morning`,
    showSnoozed: 'Show',
    unsnooze: 'Bring back',
    days: ['Today', 'Yesterday', 'This week', 'Earlier'],
    newestFirst: 'newest first',
    views: { open: 'Open', merged: 'Merged', closed: 'Closed' },
    providers: { all: 'All providers', gitlab: 'GitLab', github: 'GitHub' },
    filterBy: 'Filter by',
    filters: {
      status: 'Status',
      repository: 'Repository',
      author: 'Author',
      conflictsOnly: 'Conflicts only'
    },
    conflictsShort: 'Conflicts',
    columns: {
      repository: 'Repository',
      title: 'Title',
      ci: 'CI',
      flags: 'Flags',
      size: 'Size',
      approvals: 'Appr.',
      waiting: 'Waiting'
    },
    startReview: 'Review changes',
    overview: 'Open overview',
    previewStatus: (status: string, approvalsLeft: number) =>
      approvalsLeft > 0
        ? `GitLab says: ${status}. ${approvalsLeft} more approval${approvalsLeft === 1 ? '' : 's'} needed.`
        : `GitLab says: ${status}.`,
    comments: (count: number) => (count === 1 ? '1 comment' : `${count} comments`)
  },
  aiInput: {
    tooManyLines: (count: number, max: number) =>
      `This change has ${count.toLocaleString()} changed lines once lockfiles and generated files are left out. A model skims that much, so Kensa will not ask it. The limit is ${max.toLocaleString()}.`,
    tooManyFiles: (count: number) =>
      `This change has ${count} files to read, too many for a model to cover well.`
  },
  mrList: {
    open: 'Open',
    merged: 'Merged',
    closed: 'Closed',
    loading: 'Loading…',
    empty: 'Nothing here.',
    loadFailed: 'Could not load merge requests.'
  }
} as const;
