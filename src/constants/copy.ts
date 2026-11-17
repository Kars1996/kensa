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
  }
} as const;
