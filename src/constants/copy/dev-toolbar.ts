export const DEV_TOOLBAR_COPY = {
  devToolbar: {
    selectHint: 'Ctrl or Shift click to pick requests',
    selectAll: 'Pick all',
    selectFailed: (count: number) => `Pick ${count} failed`,
    selected: (count: number) => `${count} picked`,
    copySummary: 'Copy',
    copyWithBodies: 'Copy with bodies',
    copied: 'Copied',
    clearSelection: 'Clear',
    flagsPanel: {
      notify: 'Notifications',
      notifyHint: 'Sends a real system notification and adds a dot, as a sync would.',
      review: 'Review requested',
      mention: 'Mention',
      comments: 'New comments',
      batch: '5 at once',
      state: 'Unread state',
      stateHint: (marked: number, stored: number) =>
        `${marked} marked unread, ${stored} saved. A sync drops marks for requests that are not real.`,
      setUnread: (amount: number) => `${amount} unread`,
      clear: 'Clear all',
      dotOn: 'Taskbar dot on',
      dotOff: 'Taskbar dot off',
      updates: 'Updates',
      updatesHint: 'Shows the update prompt with made-up notes and a pretend download.',
      previewUpdate: 'Preview update prompt',
      setup: 'First run',
      setupHint: 'Opens onboarding as a preview. Nothing is saved.',
      onboarding: 'Preview onboarding'
    },
    badge: 'DEV',
    hide: 'hide',
    detail: {
      close: 'Close details',
      requestHeaders: 'Request headers',
      requestBody: 'Request body',
      responseHeaders: 'Response headers',
      responseBody: 'Response body',
      copy: 'Copy',
      noHeaders: 'None',
      timing: 'Timing',
      copyCurl: 'Copy as curl',
      copyUrl: 'Copy URL',
      rateLimited:
        'The host is limiting requests. Wait for the time in Retry-After, then try again.'
    },
    cache: {
      disk: 'On disk',
      memory: 'In memory',
      largest: 'Largest entries',
      of: 'of',
      entries: 'entries',
      queries: 'queries',
      oldest: 'Oldest entry',
      kinds: {
        mr: 'Merge request diffs',
        range: 'Commit and version diffs',
        file: 'File versions',
        asset: 'Pictures',
        commit: 'Local commit diffs'
      }
    },
    performance: {
      frames: 'Frames',
      now: 'Now',
      average: 'Average',
      lowest: 'Lowest',
      longestFrame: 'Longest frame',
      heap: 'JS heap',
      noHeap: 'Not reported',
      commands: 'Core commands',
      command: 'Command',
      count: 'Runs',
      avg: 'Avg',
      max: 'Slowest',
      requests: 'Requests',
      total: 'Total',
      median: 'Median',
      p95: '95th percentile'
    },
    cacheHint:
      'Commit patches, file versions and merge request diffs. Kensa removes the oldest ones when the cache passes its cap.',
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
  }
} as const;
