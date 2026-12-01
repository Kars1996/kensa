/** Words for resolving merge conflicts in Kensa. UK English. */
export const CONFLICT_COPY = {
  tab: 'Conflicts',
  tabWarning: 'This request has conflicts',
  banner: {
    title: (target: string) => `This request has conflicts with ${target}`,
    body: 'It cannot be merged until they are resolved. Kensa resolves them on this computer, in a copy of the repository, and pushes the result to your branch.',
    action: 'Resolve conflicts',
    web: (host: string) => `Resolve on ${host}`
  },
  menu: 'Resolve conflicts',
  settings: {
    group: 'Merge conflicts',
    strategy: 'Bring the target in by',
    strategyHint:
      'A merge adds one commit. A rebase replays your commits on the target, so history stays linear, and you resolve conflicts commit by commit. A rebase rewrites the branch, so the push uses a lease.',
    strategyOptions: { merge: 'Merging', rebase: 'Rebasing' },
    push: 'Push after committing',
    pushHint: 'Makes Commit and push the main button. Nothing is pushed until you press it.',
    diff3: 'Show the common ancestor',
    diff3Hint:
      'Adds what the file said before both changes (the diff3 style). It makes a conflict easier to understand.',
    autoOpen: 'Open the Conflicts tab for requests with conflicts',
    autoOpenHint: 'Opens the tab by itself when you open a request that cannot be merged.',
    ai: 'Suggest a resolution',
    aiHint: 'Turn this on or off in the AI settings.'
  },
  setup: {
    preparing: 'Preparing a copy of the repository…',
    preparingHint: 'Fetching both branches and starting the merge. Your own folder is not touched.',
    noClone: 'There is no clone of this project on this computer',
    noCloneBody:
      'Kensa resolves conflicts in a throwaway copy of your clone, so it needs one. Clone the repository, or point Kensa at the folder you already have.',
    clone: 'Clone this repository',
    locate: 'Locate it',
    resolveWeb: (host: string) => `Resolve on ${host} in the browser`,
    resolveWebHint: 'Meanwhile, the host has its own conflict editor.',
    failedTitle: 'Kensa could not prepare the conflicts',
    retry: 'Try again',
    auth: 'The host refused the sign-in. Check the token of this connection in Settings, or your git credentials, then try again.',
    network: 'Kensa could not reach the host. Check the connection and try again.',
    located: (name: string) => `Using ${name}`,
    locateFailed: 'That folder is not a git repository.'
  },
  files: {
    title: 'Files',
    progress: (done: number, total: number) =>
      `${done} of ${total} ${total === 1 ? 'file' : 'files'} resolved`,
    conflicts: (count: number) => `${count} ${count === 1 ? 'conflict' : 'conflicts'}`,
    unresolved: 'Unresolved',
    resolved: 'Resolved',
    binary: 'Binary',
    tooLarge: 'Too large',
    kinds: {
      bothModified: 'Both changed',
      bothAdded: 'Both added',
      deletedBySource: 'Deleted on your branch',
      deletedByTarget: 'Deleted on the target',
      bothDeleted: 'Both deleted',
      rename: 'Renamed'
    },
    resolveAll: 'Resolve all',
    allSource: 'All with your branch',
    allTarget: 'All with the target',
    allBoth: 'All with both',
    confirmTitle: (side: string) => `Resolve every open file with ${side}?`,
    confirmBody:
      'Each conflict takes that side and the other side is dropped for these files. You can open a file again afterwards.',
    confirm: 'Resolve all',
    clean: 'No file has a conflict. The branches merge cleanly.',
    upToDate: 'The target is already part of this branch. There is nothing to resolve.',
    pick: 'Pick a file on the left.'
  },
  hunk: {
    title: (index: number, total: number) => `Conflict ${index} of ${total}`,
    line: (line: number) => `line ${line}`,
    source: 'Your branch',
    target: 'Target',
    base: 'Common ancestor',
    showBase: 'Show ancestor',
    hideBase: 'Hide ancestor',
    acceptSource: 'Accept source',
    acceptTarget: 'Accept target',
    acceptBoth: 'Accept both',
    edit: 'Edit',
    editing: 'Editing the result of this conflict',
    done: 'Done',
    revert: 'Back to unresolved',
    chosen: {
      source: 'Using your branch',
      target: 'Using the target',
      both: 'Using both',
      custom: 'Edited by hand'
    },
    empty: '(nothing)',
    preview: 'Result',
    noBase: 'No ancestor in this file',
    suggest: 'Suggest resolution',
    suggesting: 'Reading this conflict…',
    suggested: 'Suggestion',
    apply: 'Apply suggestion',
    dismiss: 'Dismiss',
    confidence: { high: 'High confidence', medium: 'Medium confidence', low: 'Low confidence' },
    writtenBy: (model: string) => `Written by ${model || 'your model'}`,
    suggestFailed: 'The model did not answer in a form Kensa could read. Try again.',
    suggestSkipped: (why: string) => `Not sent to a model: ${why}.`,
    suggestHint: 'Sends only this conflict and a few lines around it to your model.'
  },
  result: {
    title: 'Result',
    hint: 'The file as it will be saved. Edit it freely.',
    edited: 'Edited by hand. The buttons above no longer change this text.',
    reset: 'Start again from the conflicts',
    markers: (count: number) =>
      `${count} ${count === 1 ? 'conflict is' : 'conflicts are'} still unresolved.`,
    stillMarkers: 'The text still has conflict markers.',
    markResolved: 'Mark as resolved',
    saving: 'Saving…',
    saved: 'Resolved',
    reopen: 'Open the conflict again',
    lines: (count: number) => `${count} lines`,
    showResult: 'Edit the result',
    hideResult: 'Back to the conflicts'
  },
  whole: {
    deletedBySource:
      'Your branch deleted this file, and the target changed it. Keep the changed file, or delete it.',
    deletedByTarget:
      'The target deleted this file, and your branch changed it. Keep your version, or delete it.',
    bothDeleted: 'Both sides deleted this file.',
    rename: 'The file was renamed or moved on one side. Pick the version to keep.',
    binary: 'This file is binary. Pick one side.',
    tooLarge: 'This file is over 1 MB. Pick one side.',
    keepSource: 'Keep your version',
    keepTarget: 'Keep the target version',
    deleteFile: 'Delete the file',
    useSource: 'Use your branch',
    useTarget: 'Use the target',
    surviving: 'What is left in the file'
  },
  finish: {
    message: 'Commit message',
    commit: 'Commit merge',
    commitAndPush: 'Commit and push',
    push: 'Push to the source branch',
    pushing: 'Pushing…',
    committing: 'Committing…',
    continueRebase: (step: number | null, steps: number | null) =>
      step && steps ? `Continue the rebase (step ${step} of ${steps})` : 'Continue the rebase',
    unresolved: (count: number) =>
      `${count} ${count === 1 ? 'file is' : 'files are'} still unresolved.`,
    committed: 'The merge commit is ready. Nothing is pushed yet.',
    pushed: 'Pushed. The request is updating.',
    pushedBody: 'The host can take a moment to check the request again. Kensa reloads it for you.',
    abort: 'Discard and close',
    abortTitle: 'Throw away this work?',
    abortBody:
      'The merge, your resolutions and the commit, if you made one, are removed from this computer. Nothing was pushed, so nothing changes on the host.',
    abortConfirm: 'Discard',
    cancel: 'Cancel',
    restart: 'Start again',
    stale: 'The branches changed on the host after you started.',
    staleBody:
      'Update to get the newest commits. Your resolutions are not carried over, so this starts again.',
    update: 'Update and retry',
    protectedBranch:
      'The host does not let anyone push to this branch. Push to another branch and open a request from it, or ask for the rule to change.',
    auth: 'The host refused the sign-in for the push. Check your git credentials or the token of this connection.',
    rejected: 'Someone pushed to the source branch after you started. Update and resolve again.',
    rebasePush: 'A rebase rewrites the branch, so the push replaces it only if nobody else pushed.',
    dirty: 'The host rejected the push.',
    skipHooks: 'Skip hooks and try again',
    done: 'Done'
  },
  keys: {
    next: 'Next conflict',
    prev: 'Previous conflict',
    source: 'Accept source',
    target: 'Accept target',
    both: 'Accept both',
    nextFile: 'Next file',
    prevFile: 'Previous file',
    resolve: 'Mark resolved'
  },
  strategy: {
    label: 'Strategy',
    merge: 'Merge',
    rebase: 'Rebase',
    switchTitle: 'Switch the way conflicts are brought together?',
    switchBody: 'This starts again. What you resolved so far is thrown away.'
  }
} as const;
