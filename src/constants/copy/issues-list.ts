export const ISSUES_LIST_COPY = {
  display: {
    button: 'Display',
    title: 'Show on issues',
    reset: 'Back to the defaults',
    id: 'Number',
    priority: 'Priority',
    status: 'Status',
    labels: 'Labels',
    parent: 'Parent',
    iteration: 'Sprint and project',
    estimate: 'Estimate',
    assignee: 'Assignee',
    comments: 'Comment count',
    pullRequests: 'Pull requests',
    loadStatus: (count: number) => `Load pull request status (${count})`,
    loadingStatus: 'Loading pull request status…',
    recentlyDeleted: 'Recycle bin…'
  },
  title: 'Issues',
  nav: 'Issues',
  back: 'Back to issues',
  scopes: {
    assigned: 'Assigned to me',
    sprint: 'Sprint',
    recent: 'Recent',
    created: 'Created by me',
    all: 'All'
  },
  scopeLabel: 'Which issues',
  groups: {
    started: 'In progress',
    todo: 'Todo',
    backlog: 'Backlog',
    done: 'Done',
    canceled: 'Canceled'
  },
  priorities: ['No priority', 'Urgent', 'High', 'Medium', 'Low'],
  priorityShort: ['None', 'Urgent', 'High', 'Medium', 'Low'],
  filters: {
    status: 'Status',
    priority: 'Priority',
    assignee: 'Assignee',
    label: 'Label',
    project: 'Project',
    unassigned: 'Unassigned'
  },
  tree: {
    parents: 'Parents',
    grouping: 'Grouping',
    flat: 'Flat list',
    status: 'Grouped by status',
    tree: 'Parent tree',
    unparented: 'Unparented',
    expand: (title: string) => `Expand ${title}`,
    collapse: (title: string) => `Collapse ${title}`,
    expandAll: 'Expand all',
    collapseAll: 'Collapse all',
    loadParents: (count: number) =>
      count === 1 ? 'Load 1 missing parent' : `Load ${count} missing parents`,
    loadingParents: 'Loading parents…',
    done: (done: number, total: number) => `${done}/${total} done`,
    setParent: 'Set parent…',
    removeParent: 'Remove parent',
    moved: (count: number, key: string) =>
      count === 1 ? `Moved 1 issue under ${key}` : `Moved ${count} issues under ${key}`,
    detached: (count: number) =>
      count === 1 ? 'Removed the parent of 1 issue' : `Removed the parent of ${count} issues`,
    undo: 'Undo',
    dismiss: 'Dismiss',
    loop: 'An issue cannot go under itself or under one of its own children.',
    context: 'Shown for context. It does not match the filters.',
    dropOn: (key: string) => `Drop to make this a child of ${key}`
  },
  filterMenu: {
    button: 'Filter',
    add: 'Add filter…',
    none: 'No filter matches',
    clear: 'Clear filters',
    remove: (field: string) => `Remove the ${field} filter`,
    change: (field: string) => `Change the ${field} filter`,
    operators: { is: 'is', isNot: 'is not', anyOf: 'is any of', noneOf: 'is none of' },
    within: 'is within',
    fields: {
      status: 'Status',
      assignee: 'Assignee',
      priority: 'Priority',
      labels: 'Labels',
      projects: 'Project',
      kinds: 'Type',
      iterations: 'Iteration',
      requests: 'Pull request',
      updated: 'Updated'
    },
    requestOptions: {
      has: 'Has a pull request',
      none: 'No pull request',
      open: 'Pull request open',
      merged: 'Pull request merged'
    },
    updated: {
      any: 'Any time',
      '1d': 'Last day',
      '7d': 'Last 7 days',
      '30d': 'Last 30 days',
      '90d': 'Last 90 days'
    }
  },
  search: 'Search issues',
  searchHint: 'Search by title, number or label',
  showClosed: 'Show closed',
  view: { list: 'List', board: 'Board' },
  board: {
    label: 'Board',
    column: (name: string, count: number) => `${name}, ${count} issues`,
    hideColumn: 'Hide column',
    showColumn: (name: string) => `Show ${name} on the board`,
    hiddenColumns: 'Hidden columns',
    hiddenColumnsHint: 'Drop a card on a column to move it there',
    columnMenu: (name: string) => `${name} options`,
    empty: 'No issues',
    dropHere: 'Drop here',
    cannotMove: 'This kind of issue cannot be in this state',
    closedHidden: 'Closed issues are hidden. Turn on Show closed to see them here.',
    pickedUp: (title: string, count: number) =>
      count > 1 ? `Picked up ${count} issues` : `Picked up ${title}`,
    over: (name: string) => `Over ${name}`,
    dropped: (name: string) => `Moved to ${name}`,
    cancelled: 'Move cancelled',
    moved: (title: string, name: string) => `${title} moved to ${name}`,
    blocked: (name: string) => `Cannot move to ${name}`
  },
  views: {
    menu: 'Views',
    saved: 'Saved views',
    none: 'No saved views yet',
    save: 'Save current view…',
    name: 'View name',
    namePlaceholder: 'For example: My bugs',
    create: 'Save view',
    delete: 'Delete view',
    reset: 'Reset filters'
  },
  queries: {
    open: 'Open an Azure DevOps query…',
    title: 'Azure DevOps queries',
    search: 'Search queries',
    loading: 'Loading…',
    none: 'No query matches',
    close: 'Close query'
  },
  count: (shown: number, total: number) =>
    shown === total ? String(total) : `${shown} of ${total}`,
  // The host's total can be longer than what is loaded. Loading more is a click, not a surprise.
  loaded: (loaded: number, total: number) =>
    `${loaded.toLocaleString()} of ${total.toLocaleString()}`,
  loadMore: 'Load more',
  loadingMore: 'Loading…',
  refresh: 'Refresh',
  refreshing: 'Refreshing…',
  savedAt: (age: string) => `Showing the last saved list · updated ${age} ago`,
  sync: {
    fresh: 'Up to date',
    refreshing: 'Refreshing…',
    saved: (age: string) => `Saved ${age} ago`,
    failed: (age: string) => `Offline · saved ${age} ago`,
    failedTip: 'Could not refresh. Showing the last saved list.',
    partial: 'A host did not answer'
  },
  justNow: 'moments',
  you: 'You',
  bulk: {
    status: 'Status',
    assignee: 'Assignee',
    priority: 'Priority',
    labels: 'Labels',
    kind: 'Type'
  },
  addIn: (group: string) => `New issue in ${group}`,
  expand: (group: string) => `Expand ${group}`,
  collapse: (group: string) => `Collapse ${group}`,
  columns: {
    priority: 'Priority',
    key: 'Number',
    status: 'Status',
    title: 'Title',
    project: 'Project',
    estimate: 'Estimate',
    assignee: 'Assignee',
    updated: 'Updated'
  },
  estimate: (points: number) => `${points} pt${points === 1 ? '' : 's'}`,
  moreLabels: (count: number) => `+${count}`,
  updatedAgo: (age: string) => `Updated ${age} ago`,
  ago: (age: string) => `${age} ago`,
  list: 'Issues'
} as const;
