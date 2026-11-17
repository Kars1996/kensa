export const COPY = {
  appName: 'Kensa',
  sidebar: {
    label: 'Kensa',
    reviewRequests: 'Review requests',
    settings: 'Settings',
    notSynced: 'Not connected',
    hide: 'Hide sidebar',
    show: 'Show sidebar',
    resize: 'Resize sidebar'
  },
  devToolbar: {
    badge: 'DEV',
    hide: 'hide',
    diffIdle: 'diff – ms',
    closeDrawer: 'Close drawer',
    clear: 'Clear',
    filter: 'Filter requests',
    tabs: {
      network: 'Network',
      sync: 'Sync',
      cache: 'Cache',
      flags: 'Flags',
      logs: 'Logs',
      performance: 'Performance'
    },
    empty: {
      network: 'No requests yet. Calls from the Rust core show up here, without tokens.',
      sync: 'No sync runs yet.',
      cache: 'Nothing cached yet.',
      flags: 'No flags evaluated yet.',
      logs: 'No log lines yet. Git commands and their timing appear here.',
      performance: 'No measurements yet.'
    },
    columns: {
      time: 'Time',
      method: 'Method',
      endpoint: 'Endpoint',
      status: 'Status',
      duration: 'Time',
      size: 'Size',
      from: 'From'
    }
  },
  titleBar: {
    search: 'Search',
    searchPlaceholder: 'Search or jump to…',
    back: 'Back',
    forward: 'Forward',
    minimise: 'Minimise',
    maximise: 'Maximise',
    restore: 'Restore',
    close: 'Close'
  },
  inbox: {
    title: 'Review requests',
    empty: 'Connect a GitLab instance to see your review requests.'
  },
  localRepo: {
    section: 'Local repositories',
    add: 'Add local repository',
    addEllipsis: 'Add local repository…',
    pickTitle: 'Choose a git repository',
    remove: 'Remove from Kensa',
    more: 'Repository options',
    errorTitle: 'Could not add the repository',
    actionFailed: 'Git could not finish that',
    tabs: { changes: 'Changes', history: 'History' },
    resizeList: 'Resize the file list',
    toolbar: {
      currentBranch: 'Current branch',
      detached: 'Detached HEAD',
      newBranch: 'New branch…',
      branchPlaceholder: 'Find a branch…',
      noBranches: 'No branches match.',
      local: 'Local',
      remote: 'On the remote',
      current: 'Current',
      deleteBranch: 'Delete branch',
      push: 'Push',
      publish: 'Publish branch',
      pushed: 'Pushed',
      pull: 'Pull',
      fetch: 'Fetch',
      fetching: 'Fetching…',
      pulling: 'Pulling…',
      pushing: 'Pushing…',
      createPr: 'Create pull request',
      noRemote: 'This repository has no remote that Kensa can open.',
      behind: (count: number) => `${count} behind`,
      ahead: (count: number) => `${count} ahead`
    },
    stash: {
      title: 'You have uncommitted changes',
      body: (branch: string) =>
        `Git cannot switch to ${branch} without overwriting them. Kensa can set them aside in a stash first. Your work stays safe in the stash list.`,
      confirm: 'Stash and switch',
      cancel: 'Cancel',
      message: (branch: string) => `Kensa: before switching to ${branch}`
    },
    deleteBranchConfirm: {
      title: 'Delete this branch?',
      body: (name: string) =>
        `Kensa will delete ${name}. Git refuses if it has commits that are not merged.`,
      confirm: 'Delete',
      cancel: 'Cancel'
    },
    newBranch: {
      title: 'New branch',
      description: 'Kensa creates the branch from the commit you are on and switches to it.',
      placeholder: 'feat/my-change',
      from: (branch: string) => `Starting from ${branch}`,
      create: 'Create branch',
      cancel: 'Cancel'
    },
    changes: {
      filter: 'Filter files…',
      staged: 'Staged changes',
      stagedTag: 'Staged',
      unstaged: 'Changes',
      stageAll: 'Stage all',
      unstageAll: 'Unstage all',
      stage: 'Stage file',
      unstage: 'Unstage file',
      discard: 'Discard changes',
      empty: 'No changes. The working tree is clean.',
      pickFile: 'Pick a file to see its changes.',
      binary: 'This file cannot be shown as text.',
      status: {
        added: 'Added',
        modified: 'Modified',
        deleted: 'Deleted',
        renamed: 'Renamed',
        untracked: 'New',
        conflicted: 'Conflict'
      }
    },
    commit: {
      summary: 'Summary (required)',
      description: 'Description',
      coAuthors: 'Co-authors',
      addCoAuthor: 'Add co-author',
      findPerson: 'Find a person…',
      noPeople: 'No one matches.',
      removeCoAuthor: 'Remove co-author',
      button: (branch: string) => `Commit to ${branch}`,
      buttonDetached: 'Commit'
    },
    ignore: {
      thisFile: (name: string) => `This file (${name})`,
      folder: (folder: string) => `The folder ${folder}`,
      extension: (extension: string) => `All ${extension} files`,
      extensionInFolder: (extension: string, folder: string) =>
        `All ${extension} files in ${folder}`,
      theseFiles: (count: number) => `These ${count} files`,
      theirFolders: (count: number) => (count === 1 ? 'Their folder' : `Their ${count} folders`),
      theirExtensions: (list: string) => `Every file with ${list}`
    },
    contextMenu: {
      stage: (count: number) => (count === 1 ? 'Stage file' : `Stage ${count} files`),
      unstage: (count: number) => (count === 1 ? 'Unstage file' : `Unstage ${count} files`),
      discard: (count: number) =>
        count === 1 ? 'Discard changes…' : `Discard changes to ${count} files…`,
      ignore: 'Add to .gitignore',
      copyPath: 'Copy path',
      copyPaths: (count: number) => `Copy ${count} paths`,
      reveal: 'Show in folder'
    },
    discardConfirm: {
      title: 'Discard changes?',
      body: (target: string) =>
        `Kensa will throw away the changes to ${target}. You cannot undo this.`,
      bodyMany: (count: number) =>
        `Kensa will throw away the changes to ${count} files. You cannot undo this.`,
      confirm: 'Discard',
      cancel: 'Cancel'
    },
    history: {
      summary: (unpushed: number) =>
        unpushed === 0 ? 'Every commit is pushed.' : `${unpushed} not pushed yet`,
      loading: 'Reading history…',
      unpushedTag: 'unpushed',
      truncated: (count: number) => `Showing the latest ${count} commits.`,
      empty: 'No commits yet.',
      loadingCommit: 'Loading this commit…'
    },
    fileCount: (count: number) => (count === 1 ? '1 file' : `${count} files`)
  },
  settings: {
    title: 'Settings',
    back: 'Back to reviews',
    soon: 'Soon',
    nav: {
      account: 'Account',
      profile: 'Profile',
      notifications: 'Notifications',
      keyboard: 'Keyboard',
      review: 'Review',
      diff: 'Diff and review',
      flagRules: 'Flag rules',
      fileCategories: 'File categories',
      desktop: 'Desktop',
      editor: 'Editor and local repos',
      providers: 'Providers',
      connections: 'Connections',
      general: 'General'
    },
    profile: {
      title: 'Profile',
      description: 'Who Kensa acts as on each connected host.',
      empty: 'Connect a GitLab to see your account here.',
      user: (username: string) => `@${username}`
    },
    notifications: {
      title: 'Notifications',
      description:
        'Choose what Kensa tells you about. Native notifications arrive with the desktop release; your choices are saved now.',
      reviewRequests: 'Review requests',
      reviewRequestsHint: 'Someone asks you to review a merge request.',
      reReviews: 'Re-reviews',
      reReviewsHint: 'New commits land on a merge request you already reviewed.',
      replies: 'Replies',
      repliesHint: 'Someone replies in a thread you started or joined.',
      approvals: 'Approvals',
      approvalsHint: 'Your merge request gets an approval.'
    },
    keyboard: {
      title: 'Keyboard',
      description: 'Every shortcut in Kensa. The command menu searches the same list.',
      toggleSidebar: 'Show or hide the sidebar',
      back: 'Go back',
      forward: 'Go forward',
      commandMenu: 'Open the command menu',
      devToolbar: 'Show or hide the dev toolbar (debug builds)'
    },
    diff: {
      title: 'Diff and review',
      description: 'How changes look everywhere in Kensa.',
      layout: 'Layout',
      layoutHint: 'Unified stacks old and new lines. Split puts them side by side.',
      unified: 'Unified',
      split: 'Split'
    },
    editor: {
      title: 'Editor and local repos',
      description: 'Desktop only. Kensa never pushes or commits on its own.',
      repos: 'Repositories on this computer',
      reposHint: 'Kensa lists the commits you have not pushed yet for each one.',
      noRepos: 'No repositories yet.',
      remove: 'Remove'
    },
    general: {
      title: 'General',
      description: 'The app and its data on this computer.',
      version: 'Version',
      cache: 'Local cache',
      cacheHint:
        'Diffs and file versions kept on disk so repeat visits are instant. Kensa keeps the cache under 512 MB.',
      clearCache: 'Clear cache',
      cleared: 'Cleared'
    },
    soonPage: {
      flagRules: 'Flag rules arrive in milestone 3.',
      fileCategories: 'File categories arrive in milestone 3.'
    },
    connections: {
      title: 'Connections',
      description:
        'GitLab and GitHub side by side. Kensa never pushes on its own; every write is something you clicked.',
      addGitlab: 'Add GitLab instance',
      addGithub: 'Add GitHub',
      githubSoon: 'GitHub arrives in milestone 5.',
      empty: 'No hosts yet. Add a self-managed GitLab to start.',
      connected: 'Connected',
      checking: 'Checking…',
      recheck: 'Check again',
      replaceToken: 'Replace token',
      remove: 'Remove',
      selfManaged: (version: string) => `Self-managed ${version}`,
      polling: 'Check for changes',
      pollingFocused: 'Window open (seconds)',
      pollingBackground: 'In the background (seconds)',
      removeTitle: 'Remove this connection?',
      removeBody: (url: string) =>
        `Kensa deletes the token for ${url} from the keychain and the data it cached for that host.`,
      removeConfirm: 'Remove',
      cancel: 'Cancel',
      checkedOk: (version: string) => `Reachable. GitLab ${version}.`,
      add: {
        title: 'Add a GitLab instance',
        url: 'Instance URL',
        urlPlaceholder: 'gitlab.example.com',
        token: 'Personal access token',
        tokenHint:
          'Needs api and read_repository. Role Developer or higher on the groups you review.',
        tokenPlaceholder: 'glpat-…',
        ca: 'CA bundle (optional)',
        caHint:
          'A PEM file that your company CA signed. Kensa adds it to its trust. It never turns TLS checks off.',
        caPlaceholder: 'Path to a .pem file',
        browse: 'Browse…',
        connect: 'Connect',
        connecting: 'Connecting…',
        keychain:
          'The token is saved in your operating system keychain. It never touches the webview or the database.'
      },
      token: {
        title: 'Replace the token',
        description: 'Paste a new token. Kensa checks it before it replaces the old one.',
        save: 'Save token'
      }
    }
  },
  commandMenu: {
    placeholder: 'Search or jump to…',
    empty: 'Nothing matches.',
    goTo: 'Go to',
    repositories: 'Local repositories',
    actions: 'Actions',
    toggleSidebar: 'Toggle sidebar',
    toggleDevToolbar: 'Show or hide dev toolbar'
  },
  errors: {
    unknown: 'Something went wrong.',
    notARepo: (path: string) => `${path} is not a git repository.`,
    dismiss: 'Close'
  }
} as const;
