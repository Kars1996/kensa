/** Words for personal notes and todos. They are kept on this machine and never sent to a host. */
export const PERSONAL_COPY = {
  card: {
    title: 'Your notes',
    private: 'Only on this computer',
    todos: 'Todos',
    notes: 'Notes',
    addTodo: 'Add a todo',
    addTodoPlaceholder: 'Add a todo and press Enter',
    addNote: 'Add a note',
    notePlaceholder: 'Write a note. It stays on this computer.',
    empty: 'Nothing yet. Your todos and notes for this place live here.',
    saved: 'Saved',
    saving: 'Saving…',
    saveFailed: 'Not saved',
    filter: { open: 'Open', done: 'Done', all: 'All' },
    openCount: (count: number) => (count === 0 ? 'All done' : `${count} open`),
    pin: 'Pin',
    unpin: 'Unpin',
    delete: 'Delete',
    deleteNote: 'Delete note',
    confirmDelete: 'Delete this?',
    confirmYes: 'Delete',
    confirmNo: 'Keep',
    due: 'Due date',
    setDue: 'Set a due date',
    clearDue: 'Clear the date',
    today: 'Today',
    tomorrow: 'Tomorrow',
    nextWeek: 'Next week',
    dragHandle: 'Drag to reorder. Alt with the arrow keys also moves it.',
    toggle: (done: boolean) => (done ? 'Mark as not done' : 'Mark as done'),
    where: 'Where',
    moveTo: 'Keep it on',
    dueOverdue: (text: string) => `${text}, overdue`,
    editNote: 'Edit',
    doneEditing: 'Done',
    plainNote: 'Plain text note',
    noFiles: 'Personal notes keep text only. Files are not uploaded.'
  },
  place: {
    here: {
      request: 'On this request',
      issue: 'On this issue',
      branch: 'On this branch',
      general: 'General'
    },
    on: (kind: 'request' | 'issue' | 'branch' | 'general', label: string) =>
      kind === 'general' ? 'General' : kind === 'branch' ? `On branch ${label}` : `On ${label}`,
    related: {
      request: 'The linked request',
      issue: 'The linked issue',
      branch: 'The branch',
      general: 'General'
    },
    chip: {
      request: 'request',
      issue: 'issue',
      branch: 'branch',
      general: 'general'
    },
    picker: {
      title: 'Where to keep it',
      general: 'General, no place'
    }
  },
  strip: {
    title: 'Your todos for this branch',
    empty: 'No todos here yet.',
    add: 'Add a todo',
    expand: 'Show your todos',
    collapse: 'Hide your todos',
    open: 'Open all your todos',
    noBranch: 'Check out a branch to keep todos on it.'
  },
  peek: {
    title: 'Your todos',
    add: 'Add'
  },
  page: {
    title: 'Your todos',
    description: 'Everything you wrote for yourself, in one place. It stays on this computer.',
    filters: { open: 'Open', due: 'Due today or overdue', done: 'Done' },
    emptyOpen: 'Nothing left to do',
    emptyOpenHint: 'Add a todo above, or write one on a request, an issue or a branch.',
    emptyDue: 'Nothing is due',
    emptyDueHint: 'Todos with a date of today or earlier show here.',
    emptyDone: 'No finished todos yet',
    emptyDoneHint: 'Todos you tick off appear here.',
    addPlaceholder: 'Add a todo and press Enter',
    goTo: 'Open',
    generalGroup: 'General',
    noJump: 'This place is not open on this computer',
    count: (open: number) => (open === 0 ? 'No open todos' : `${open} open`),
    export: 'Copy as Markdown',
    exported: 'Copied'
  },
  quickAdd: {
    todoTitle: 'Add a todo',
    noteTitle: 'Add a note',
    todoPlaceholder: 'What needs doing?',
    notePlaceholder: 'Write a note',
    where: (label: string) => `Keep on ${label}`,
    submit: 'Add',
    cancel: 'Cancel',
    saved: 'Added'
  },
  command: {
    addTodo: 'Add a todo…',
    addNote: 'Add a note…',
    goTo: 'Go to your todos',
    group: 'Your notes',
    result: 'Todo',
    noteResult: 'Note'
  },
  shortcuts: {
    addTodo: 'Add a todo for this place',
    openTodos: 'Open your todos'
  },
  reminder: {
    title: 'A todo is due',
    many: (count: number) => `${count} todos are due`
  },
  settings: {
    title: 'Notes and todos',
    description:
      'Your own notes and todo list on requests, issues and branches. They stay on this computer.',
    nav: 'Notes and todos',
    onShort: 'Notes card on',
    offShort: 'Notes card off',
    showGroup: 'Where it shows',
    showRequests: 'On requests',
    showRequestsHint: 'The notes card on a pull or merge request page.',
    showIssues: 'On issues',
    showIssuesHint: 'The notes card in the sidebar of an issue.',
    showBranches: 'On local branches',
    showBranchesHint: 'The todo strip beside the commit box, and the count on the branch button.',
    badge: 'Count of open todos',
    badgeHint: 'A number beside Your todos in the sidebar.',
    placement: 'Place on a request',
    placementHint: 'The right column, or below the description.',
    placements: { side: 'Right column', below: 'Below the description' },
    listGroup: 'Lists',
    defaultScope: 'Where a new item goes',
    defaultScopeHint: 'The place you are on, or General with no place.',
    defaultScopes: { here: 'The place I am on', general: 'General' },
    sort: 'Order',
    sortHint: 'Pinned items always come first.',
    sorts: { manual: 'My own order', newest: 'Newest first', oldest: 'Oldest first' },
    doneMode: 'Done todos',
    doneModeHint: 'Whether a todo you ticked off stays in the list.',
    doneModes: { show: 'Always show', hide: 'Always hide', afterDays: 'Hide after some days' },
    doneDays: 'Hide after',
    doneDaysHint: 'Days after ticking off, when done todos hide.',
    days: (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`,
    format: 'Notes are written in',
    formatHint: 'Markdown shows formatting as you type. Plain text is just text.',
    formats: { markdown: 'Markdown', plain: 'Plain text' },
    confirmDelete: 'Ask before deleting',
    confirmDeleteHint: 'Notes and todos are deleted for good, so Kensa asks first.',
    remind: 'Remind me when a todo is due',
    remindHint:
      'A desktop notification at the due time, or at the snooze hour for a date with no time. Quiet hours and pause apply.',
    dataGroup: 'Your data',
    export: 'Copy everything as Markdown',
    exportHint: 'All notes and todos, grouped by place, for a backup or another tool.',
    exported: 'Copied'
  }
} as const;
