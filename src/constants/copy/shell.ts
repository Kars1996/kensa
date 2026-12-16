export const SHELL_COPY = {
  sidebar: {
    label: 'Kensa',
    reviewRequests: 'Review requests',
    issues: 'Issues',
    unread: 'Something here is waiting for you',
    removeRepo: 'Remove from sidebar',
    customize: {
      hint: 'Choose which pages show, in what order, and how the numbers look. You can also right-click a page.',
      title: 'Customize sidebar',
      open: 'Customize sidebar…',
      badge: 'Number beside each page',
      badges: { count: 'Count', dot: 'Dot', none: 'None' },
      pages: 'Pages',
      repos: 'Repositories',
      visibility: 'Visibility',
      always: 'Always show',
      active: 'Only with items',
      never: "Don't show"
    },
    reviewing: 'Reviewing',
    mine: 'My merge requests',
    mentions: 'Mentions',
    flagged: 'Flagged for me',
    settings: 'Settings',
    notSynced: 'Not connected',
    hide: 'Hide sidebar',
    show: 'Show sidebar',
    resize: 'Resize sidebar'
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
  tabs: {
    strip: 'Open tabs',
    untitled: 'Untitled',
    close: 'Close tab',
    closeOthers: 'Close other tabs',
    closeRight: 'Close tabs to the right',
    pin: 'Pin tab',
    unpin: 'Unpin tab',
    copyLink: 'Copy address',
    unread: 'Has something new',
    scrollLeft: 'Scroll tabs left',
    scrollRight: 'Scroll tabs right',
    kinds: { request: 'Request', issue: 'Issue', repo: 'Local repository', page: 'Page' }
  },
  focus: {
    all: 'All accounts',
    everything: 'All',
    hint: 'Focus one account to leave the others out of your lists and counts. They stay connected and keep syncing.',
    focusOn: (name: string) => `Focus on ${name}`
  },
  tray: {
    popover: {
      title: 'Waiting on you',
      empty: 'Nothing is waiting on you.',
      open: 'Open Kensa',
      snooze: 'Snooze all until morning',
      pause: 'Pause notifications for 1 hour',
      quit: 'Quit Kensa'
    },
    closeTitle: 'Keep running in the tray when I close the window',
    closeHint:
      'Closing hides Kensa instead of quitting, so notifications keep coming. Quit from the tray icon.',
    minimizedTitle: 'Start hidden in the tray when the computer starts',
    minimizedHint:
      'When Kensa starts with Windows it waits in the tray until you open it. Opening Kensa yourself always shows the window.'
  },
  autostart: {
    title: 'Start when I sign in',
    hint: 'Kensa opens with Windows, so your review requests are ready before you ask.'
  },
  update: {
    title: (version: string) => `Kensa ${version} is ready`,
    body: (current: string) =>
      `You have ${current}. Updating takes a few seconds and keeps your settings and repos.`,
    ready: 'Installed. Restart to start using it.',
    failed: 'The update could not be installed.',
    install: 'Install and restart',
    restart: 'Restart now',
    retry: 'Try again',
    later: 'Later',
    skip: 'Skip this version',
    done: 'Close preview',
    downloading: (percent: number) => `Downloading ${percent}%`,
    check: 'Check for updates',
    checking: 'Checking…',
    current: 'You are on the latest version.',
    auto: 'Check for updates automatically',
    autoHint: 'Looks shortly after start and every six hours. Installing always asks you first.',
    available: (version: string) => `Version ${version} is available.`,
    error: 'Could not reach the update server.'
  },
  menus: {
    openLink: 'Open link',
    copyLink: 'Copy link',
    copyHash: 'Copy commit hash',
    copyMessage: 'Copy message',
    copyName: 'Copy name',
    copyPath: 'Copy path',
    copyTitle: 'Copy title',
    openJob: 'Open job',
    openWeb: 'Open on the web',
    markViewed: 'Mark as viewed',
    scrollTo: 'Go to file'
  },
  selection: {
    count: (count: number) => `${count} selected`,
    clear: 'Clear selection',
    selectRow: 'Select row',
    markRead: 'Mark read',
    markUnread: 'Mark unread',
    snooze: 'Snooze',
    unsnooze: 'Unsnooze',
    openInBrowser: 'Open in browser',
    copyLinks: 'Copy links',
    stage: 'Stage',
    unstage: 'Unstage',
    discard: 'Discard'
  },
  errors: {
    unknown: 'Something went wrong.',
    notARepo: (path: string) => `${path} is not a git repository.`,
    dismiss: 'Close'
  },
  sync: {
    refresh: 'Refresh',
    syncing: 'Syncing…',
    offline: 'Offline',
    notSynced: 'Not synced yet',
    justNow: 'Synced just now',
    failed: 'Could not sync',
    offlineHint: 'No connection. Showing the last saved list.',
    ago: (age: string) => `Synced ${age} ago`
  },
  privacy: {
    title: 'Privacy',
    description:
      'Blur or hide names, titles and other details while you share your screen or work in public.',
    mode: 'Mode',
    modeHint:
      'Blur shows a detail again when you point at it. Hide removes it until you turn privacy off.',
    modes: { off: 'Off', blur: 'Blur', hide: 'Hide' },
    scope: 'What to cover',
    scopeHint: 'Details of these kinds follow the mode. The rest show as normal.',
    kinds: {
      name: { title: 'Names and usernames', sample: 'Ada Lovelace' },
      avatar: { title: 'Avatars', sample: '' },
      email: { title: 'Email addresses', sample: 'ada@example.com' },
      path: { title: 'Hosts, repositories and paths', sample: 'platform/payments-api' },
      title: { title: 'Merge request and issue titles', sample: 'Fix rounding in refunds' },
      body: { title: 'Descriptions and comments', sample: 'Looks good once the tests pass.' },
      branch: { title: 'Branch names and commit messages', sample: 'ada/fix-refund-rounding' },
      secret: {
        title: 'Tokens, expiry dates and addresses in the dev toolbar',
        sample: 'glpat-••••'
      }
    },
    blurOnBlur: 'Cover the window when it loses focus',
    blurOnBlurHint:
      'Blurs everything while another window is in front, such as a screen sharing tool.',
    hotkey: 'Shortcut',
    hotkeyHint: 'Turns privacy mode on as blur, and off again. Change it on the Keyboard page.',
    preview: 'Preview',
    previewHint: 'This card shows how your choices look. Point at a blurred detail to read it.',
    hidden: 'Hidden',
    hiddenText: '••••••••',
    indicator: 'Privacy on',
    indicatorTip: (mode: string) => `Privacy mode is on (${mode}). Click to turn it off.`,
    notification: { title: 'Kensa', body: 'Something needs your attention' },
    notificationMany: (count: number) => `${count} requests need your attention`
  }
} as const;
