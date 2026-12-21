export const ISSUES_ACTIONS_COPY = {
  create: {
    title: 'New issue',
    project: 'Project',
    kind: 'Type',
    titleField: 'Title',
    titlePlaceholder: 'Issue title',
    description: 'Description',
    descriptionPlaceholder: 'Add a description…',
    assignee: 'Assignee',
    priority: 'Priority',
    labels: 'Labels',
    createMore: 'Create more',
    submit: 'Create issue',
    creating: 'Creating…',
    created: (key: string) => `Created ${key}`,
    open: 'Open',
    failed: 'Could not create the issue',
    noProject: 'Choose a project',
    cancel: 'Cancel',
    account: 'Account',
    noPeople: 'Nobody to assign',
    breadcrumb: 'New issue',
    expand: 'Expand',
    shrink: 'Make smaller',
    close: 'Close',
    status: 'Status',
    iteration: 'Iteration',
    noIteration: 'No iteration',
    more: 'More properties',
    parent: 'Parent',
    noParent: 'No parent',
    clearParent: 'Remove parent',
    attach: 'Attach files',
    uploading: 'Uploading…',
    typeTitle: 'Type of work item',
    typeHelp: 'Each type has its own states and fields.',
    suggested: 'Suggested',
    accept: 'Accept',
    dismiss: 'Dismiss suggestion',
    suggestedType: (kind: string) => `Suggested type: ${kind}`,
    kindHints: {
      bug: 'Something that is broken',
      task: 'A piece of work to do',
      'user story': 'Value for a person who uses it',
      feature: 'A capability that ships on its own',
      epic: 'A large goal made of features',
      'product backlog item': 'Value for a person who uses it',
      issue: 'Something to look into',
      requirement: 'Something the product must do'
    } as Record<string, string>
  },
  delete: {
    title: (count: number) => (count === 1 ? 'Delete this issue?' : `Delete ${count} issues?`),
    body: (count: number, single: string) =>
      count === 1
        ? `${single} moves to the recycle bin of the host. You can restore it from the recycle bin.`
        : `${count} issues move to the recycle bin of the host. You can restore them from the recycle bin.`,
    children: (count: number) =>
      count === 1
        ? 'This issue has 1 sub-issue. It stays and loses its parent.'
        : `This issue has ${count} sub-issues. They stay and lose their parent.`,
    childrenMany: (count: number) => `${count} sub-issues stay and lose their parent.`,
    confirm: 'Delete',
    cancel: 'Cancel',
    done: (single: string) => `Deleted ${single}. It is in the Azure recycle bin.`,
    doneMany: (count: number) => `Deleted ${count} issues. They are in the Azure recycle bin.`,
    destroyed: (single: string) => `Deleted ${single} permanently`,
    undo: 'Undo',
    restored: (single: string) => `Restored ${single}`,
    restoredMany: (count: number) => `Restored ${count} issues`,
    deleting: 'Deleting…',
    recentTitle: 'Recycle bin',
    recentBody:
      'Deleted issues that the host still keeps. Restore one to bring it back, or delete it permanently.',
    recentEmpty: 'Nothing was deleted lately',
    recentEmptyBody: 'Issues you delete go to the recycle bin and show up here.',
    restore: 'Restore',
    destroy: 'Delete permanently',
    destroyTitle: (key: string) => `Delete ${key} permanently?`,
    destroyBody: 'It is removed from the host for good. This cannot be undone.',
    deletedBy: (name: string, age: string) => `Deleted by ${name}, ${age} ago`,
    deletedAgo: (age: string) => `Deleted ${age} ago`,
    loadFailed: 'Could not read the recycle bin. Check your connection and try again.',
    permissionHint: 'Permanent delete needs a permission on the host that most people do not have.',
    menuHint: 'Delete'
  },
  requests: {
    none: 'No pull request',
    count: (count: number) => (count === 1 ? '1 pull request' : `${count} pull requests`),
    state: {
      none: 'None',
      unknown: 'Not loaded',
      open: 'Open',
      merged: 'Merged',
      closed: 'Closed'
    },
    stateLabel: (state: string) =>
      ({ unknown: 'Status not loaded', open: 'Open', merged: 'Merged', closed: 'Closed' })[state] ??
      state,
    draft: 'Draft',
    by: (name: string) => `by ${name}`,
    notLoaded: (id: number) => `!${id} · status not loaded`,
    loadStatus: 'Load pull request status',
    loading: 'Loading…',
    openInKensa: 'Open in Kensa',
    openOnWeb: 'Open on the web',
    reviewers: (approved: number, rejected: number, waiting: number) => {
      const parts = [
        approved > 0 ? `${approved} approved` : '',
        rejected > 0 ? `${rejected} rejected` : '',
        waiting > 0 ? `${waiting} waiting` : ''
      ].filter(Boolean);
      return parts.length > 0 ? parts.join(', ') : 'No review yet';
    },
    create: 'Create pull request',
    createHint: 'Open the pull request dialog for a clone of this project, with this issue linked',
    noClone: 'No local clone of this project is known.',
    locate: 'Locate a clone…',
    clone: 'Clone it…',
    located: 'Clone added'
  },
  errors: {
    delete: 'Could not delete the issue',
    restore: 'Could not restore the issue',
    loadDeleted: 'Could not read the recycle bin',
    loadRequests: 'Could not read the pull requests',
    update: 'Could not update the issue',
    changeKind: 'Could not change the type',
    comment: 'Could not post the comment',
    editComment: 'Could not change the comment',
    deleteComment: 'Could not delete the comment',
    link: 'Could not link the work item',
    unlink: 'Could not unlink the work item',
    searchRequests: 'Could not search Azure DevOps'
  },
  mention: {
    check: 'Check this work item',
    checking: 'Checking…',
    notFound: (id: number) => `No work item #${id} found`,
    open: (id: number) => `Open work item #${id}`
  },
  links: {
    title: 'Work items',
    add: 'Add work item',
    none: 'No work items are linked yet.',
    suggested: 'Suggested from the description',
    linkSuggestion: (key: string) => `Link ${key}`,
    unlink: (key: string) => `Unlink ${key}`,
    search: 'Search by title or number',
    mine: 'Assigned to me',
    recent: 'Recent',
    results: 'Results',
    loading: 'Loading…',
    empty: 'No work items found',
    loadFailed: 'Could not load the work items',
    open: (key: string) => `Open ${key}`
  },
  command: {
    goTo: 'Go to Issues',
    create: 'Create issue',
    changeKind: 'Change type of the selected issues',
    group: 'Issues'
  },
  kindChange: {
    done: (count: number) =>
      count === 1 ? 'Changed the type of 1 issue' : `Changed the type of ${count} issues`,
    partial: (changed: number, failed: number) =>
      `Changed ${changed}, ${failed} could not be changed`
  },
  hints: { navigate: 'Move', open: 'Open', select: 'Select', back: 'Back' },
  fixtures: {
    label: 'Sample issues',
    hint: 'Show made-up issues instead of asking the host. Development builds only.'
  }
} as const;
