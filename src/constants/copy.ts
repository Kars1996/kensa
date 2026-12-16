export const COPY = {
  appName: 'Kensa',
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
  inbox: {
    title: 'Review requests',
    refresh: 'Refresh',
    refreshing: 'Refreshing…',
    notConnectedTitle: 'Connect GitLab to see your reviews',
    notConnectedBody:
      'Connect GitLab or GitHub with a personal access token to see the reviews waiting on you. The token stays in your system keychain.',
    connect: 'Connect GitLab',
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
  mr: {
    review: {
      title: 'AI review',
      intro:
        'Reads the diff, looks at a few related parts of the code when it needs to, and lists what looks wrong. It can be mistaken, so every finding is checked against the file and marked by how far it can be trusted.',
      run: 'Review with AI',
      again: 'Review again',
      reading: 'Reading the change…',
      lookingUp: 'Looking at related code…',
      checking: 'Checking the findings…',
      unreadable: 'The model did not answer in a form Kensa could read. Try again.',
      count: (count: number) => `${count} ${count === 1 ? 'finding' : 'findings'}`,
      nothing: 'Nothing stood out. That does not mean there is nothing to find.',
      writtenBy: (model: string) => `Written by ${model || 'your model'}`,
      severity: { bug: 'Bug', risk: 'Risk', nit: 'Nit' },
      confidence: {
        checked: 'Code found, model is confident',
        likely: 'Code found',
        unverified: 'Could not find this code'
      },
      addDraft: 'Add as draft comment',
      comment: 'Post as comment',
      posted: 'Added',
      dismiss: 'Dismiss',
      looked: (count: number) =>
        `Also read ${count} other ${count === 1 ? 'part' : 'parts'} of the code`,
      diffOnly: 'Read only the diff',
      caution: 'Check before you rely on it'
    },
    guide: {
      allSteps: 'All steps',
      none: 'This merge request has no commits to step through.',
      fromCommits: 'These steps are the commits, in the order they were made.',
      draftedBy: (model: string) => `Drafted by ${model || 'your model'}`,
      draft: 'Draft steps with AI',
      redraft: 'Draft again',
      update: 'Update for the new push',
      stale:
        'This guide is from an earlier push. Updating sends only what changed, so it costs far less than drafting again.',
      drafting: 'Drafting…',
      aiHint:
        'Turn on AI in Settings to group the changes into steps with a short explanation of each.',
      unreadable: 'The model did not send steps Kensa could read. Try again.',
      restTitle: 'Everything else',
      restSummary: 'Files the draft did not place in a step.',
      reviewed: 'Reviewed',
      next: (title: string) => `Next: ${title}`,
      finish: 'Mark the last step reviewed'
    },
    overview: {
      summary: 'Summary',
      summarise: 'Summarise with AI',
      summarising: 'Reading the change…',
      writtenBy: (model: string) => `Written by ${model || 'your model'}`,
      flagged: 'Flagged for review',
      severity: { review: 'review closely', block: 'blocking', 'heads-up': 'heads-up' },
      matches: (patterns: string) => `matches ${patterns}`,
      overLines: (count: number) => `more than ${count} lines changed`,
      openChanges: 'Open changes',
      lines: 'lines',
      totalNote: (total: number, real: number) =>
        `${total} lines in total. Only the ${real} lines of real changes are shown by default; lockfiles are summarised and generated files hidden.`,
      failedJobs: (count: number) => `${count} failed`,
      on: 'on',
      flaggedCount: (count: number) => `${count} ${count === 1 ? 'rule' : 'rules'} matched`,
      whatChanged: 'What changed',
      filesAndLines: (files: number, lines: number) =>
        `${files} ${files === 1 ? 'file' : 'files'}, ${lines} lines`,
      lineKinds: {
        changes: 'Changes',
        tests: 'Tests',
        dependencies: 'Dependencies',
        generated: 'Generated',
        binaries: 'Binaries'
      },
      commits: 'Commits',
      allCommits: (count: number) => `See all ${count} commits`,
      pipeline: 'Pipeline',
      jobs: (count: number) => `${count} ${count === 1 ? 'job' : 'jobs'}`,
      openPipeline: 'Open the pipeline'
    },
    back: 'Back to review requests',
    linkCopied: 'Link copied',
    dismiss: 'Dismiss',
    openOnGithub: 'Open on GitHub',
    openInGitlab: 'Open on the web',
    openOnHost: (host: string) => `Open on ${host}`,
    tabs: {
      overview: 'Overview',
      guide: 'Guide',
      changes: 'Changes',
      commits: 'Commits',
      pipeline: 'Pipeline'
    },
    description: 'Description',
    noDescription: 'No description.',
    openedAgo: (age: string, commits: number | undefined) =>
      `opened ${age ? `${age} ago` : 'recently'}${commits ? ` · ${commits} ${commits === 1 ? 'commit' : 'commits'}` : ''}`,
    edit: 'Edit',
    save: 'Save',
    saving: 'Saving…',
    cancel: 'Cancel',
    descriptionPlaceholder: 'Describe what changed and why.',
    reviewers: 'Reviewers',
    assignees: 'Assignees',
    labels: 'Labels',
    milestone: 'Milestone',
    none: 'None',
    add: 'Add',
    searchPeople: 'Find a person…',
    searchLabels: 'Find a label…',
    noMatches: 'No matches.',
    clearMilestone: 'No milestone',
    pipeline: 'Pipeline',
    state: 'State',
    branches: (source: string, target: string) => `${source} → ${target}`,
    loading: 'Loading…',
    loadFailed: 'Could not load this merge request.',
    loadError: {
      title: 'Could not load this request',
      lead: 'Kensa asked the host for this request and the answer did not work.',
      reason: 'The reason',
      noReason: 'The host gave no reason.',
      host: 'Host',
      request: 'Request',
      status: 'HTTP status',
      retry: 'Retry',
      retrying: 'Retrying…',
      copy: 'Copy details',
      copied: 'Copied',
      openWeb: 'Open in browser',
      networkLog: 'Show in the network log',
      // The page reads these words in the reason to say what kind of problem it is.
      hints: {
        unauthorized: 'The token may have expired, or it may lack the scope to read this request.',
        notFound:
          'The request, the repository or the token access was not found. Refresh the inbox, and check the token.',
        unreadable:
          'The host answered, but with a shape Kensa does not expect. This is a Kensa bug. Copy the details into an issue.',
        network: 'Kensa could not reach the host. Check the network and the VPN.',
        other: 'Retry first. Copy the details if it keeps failing.'
      }
    },
    warnings: {
      banner: 'Some details could not load',
      retry: 'Retry',
      show: 'Show what failed',
      hide: 'Hide'
    },
    actionFailed: 'GitLab could not finish that',
    noChanges: 'This merge request has no changes.',
    markDraft: 'Mark as draft',
    markReady: 'Mark as ready',
    close: 'Close merge request',
    reopen: 'Reopen',
    states: { opened: 'Open', merged: 'Merged', closed: 'Closed', locked: 'Locked' },
    approvedBadge: 'Approved',
    editTitle: 'Edit title',
    editTitleHint: 'Double-click to edit the title',
    refresh: {
      action: 'Refresh',
      refreshing: 'Refreshing…',
      updated: (age: string) => `Updated ${age}`,
      failed: 'Could not refresh',
      failedTip: 'Could not refresh. Showing what was loaded before.',
      toastNewCommits: 'New commits were pushed to this request'
    },
    rerequest: 'Ask to review again',
    people: {
      details: 'People and labels',
      addAsRequired: 'Add as a required reviewer',
      requestReview: 'Request review',
      requestReviewFrom: 'Request review from…',
      requestReviewHint: 'Ask someone to review this request',
      reviewers: 'Reviewers',
      assignees: 'Assignees',
      labels: 'Labels',
      milestone: 'Milestone',
      noReviewers: 'No one has been asked to review yet.',
      noAssignees: 'No one is assigned.',
      noLabels: 'No labels.',
      noMilestone: 'No milestone.',
      searchPeople: 'Find a person…',
      searchLabels: 'Find or add a label…',
      searchMinimum: 'Type at least two letters to search GitHub.',
      noMatches: 'No matches.',
      add: (what: string) => `Add ${what.toLowerCase()}`,
      remove: (name: string) => `Remove ${name}`,
      addLabel: (name: string) => `Add the label "${name}"`,
      required: 'Required',
      optional: 'Optional',
      makeRequired: 'Make required',
      makeOptional: 'Make optional',
      askAgain: 'Ask to review again',
      you: 'you',
      alreadyAsked: 'Already asked',
      author: 'Author',
      // The words of each host for what a reviewer decided or has not decided yet.
      status: {
        gitlab: {
          approved: 'Approved',
          approvedWithSuggestions: 'Approved',
          none: 'Requested',
          waiting: 'Waiting',
          rejected: 'Changes requested'
        },
        github: {
          approved: 'Approved',
          approvedWithSuggestions: 'Approved',
          none: 'Requested',
          waiting: 'Waiting',
          rejected: 'Changes requested'
        },
        azure: {
          approved: 'Approved',
          approvedWithSuggestions: 'Approved with suggestions',
          none: 'No vote',
          waiting: 'Waiting for the author',
          rejected: 'Rejected'
        }
      },
      failed: 'The host could not change the reviewers',
      assigneeFailed: 'The host could not change the assignees',
      labelsFailed: 'The host could not change the labels'
    },
    commitList: { copySha: 'Copy the full hash' },
    pipelinePage: {
      title: 'Pipeline',
      none: 'This merge request has no pipeline yet.',
      open: 'Open in GitLab',
      retryFailed: 'Retry failed jobs',
      retryJob: 'Retry',
      explain: 'Explain with AI',
      explaining: 'Reading the log…',
      explainedBy: (model: string) => `Explained by ${model || 'your model'}`,
      findings: (count: number) =>
        `${count} ${count === 1 ? 'finding' : 'findings'} from security jobs`,
      showInDiff: 'Show in diff',
      start: 'Start',
      loadingLog: 'Loading the log…',
      logFailed: 'Could not read the log.',
      emptyLog: 'This job has no log yet.'
    },
    fileView: { flat: 'Flat list', tree: 'Folder tree' },
    filesTitle: 'Files',
    toolbarSummary: (files: number, lines: number) =>
      `${files} ${files === 1 ? 'file' : 'files'} · ${lines} lines to review`,
    whitespaceHidden: 'Whitespace hidden',
    whitespace: 'Ignore whitespace',
    whitespaceHint: 'Hide lines that changed only in spaces or indentation',
    fileMenu: {
      placeholder: 'Filter files',
      clear: 'Clear the search',
      quick: 'Quick filters',
      categories: 'Categories in this repo',
      newCategory: 'New category from a path pattern…',
      files: (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`,
      quickNames: {
        dependencies: 'Only lockfiles and manifests',
        unviewed: "Hide files I've viewed",
        threads: 'Only files with threads',
        flagged: 'Only flagged'
      }
    },
    filesShow: 'Show the file list',
    filesHide: 'Hide the file list',
    hideFile: 'Hide from this review',
    hiddenCount: (count: number) => `${count} hidden`,
    hiddenByRules: (count: number) => `${count} hidden by your category rules`,
    showHidden: 'Show',
    fileFilters: {
      all: 'All',
      flagged: 'Flagged',
      unviewed: 'Not viewed',
      threads: 'With threads',
      tests: 'Tests',
      dependencies: 'Dependencies',
      generated: 'Generated',
      binaries: 'Binaries'
    },
    viewed: {
      mark: 'Viewed',
      unmark: 'Mark as not viewed',
      label: 'Viewed',
      progress: (done: number, total: number) => `${done} of ${total} viewed`,
      changed: 'Changed since you viewed it'
    },
    scope: {
      all: 'All changes',
      commit: 'Commit',
      of: 'of',
      commits: 'Commits',
      search: 'Find a commit',
      sinceReview: 'Since your review',
      sinceReviewHint: 'Pushes since you last commented. Click to see only those changes.',
      changed: 'Changed since your review',
      newBadge: 'New',
      newCommits: (count: number) => `${count} new ${count === 1 ? 'commit' : 'commits'}`,
      compareVersions: 'Compare versions',
      version: 'Version',
      from: 'From',
      to: 'To',
      compare: 'Compare',
      oneVersion: 'This merge request has only one version.',
      previous: 'Previous commit',
      next: 'Next commit',
      showAll: 'Show all changes',
      commentsOff: 'Switch to All changes to leave a comment'
    },
    approvals: {
      codeOwners: (name: string) => `Code owners · ${name}`,
      ofTotal: (done: number, total: number) => `${done} of ${total}`,
      title: 'Approvals',
      approve: 'Approve',
      unapprove: 'Remove approval',
      none: 'This host has no approval rules for this project.',
      progress: (done: number, needed: number) => `${done} of ${needed} approvals`,
      approved: 'Approved',
      cannot: 'You cannot approve this merge request.',
      approvedBy: 'Approved by',
      reviewers: 'Reviewers',
      required: 'Required',
      rerequest: 'Ask to review again',
      votes: {
        approved: 'Approved',
        approvedWithSuggestions: 'Approved with suggestions',
        none: 'No vote yet',
        waiting: 'Waiting for the author',
        rejected: 'Rejected'
      }
    },
    merge: {
      notReady: 'Not ready to merge',
      title: 'Merge',
      ready: 'Ready to merge',
      checking: 'GitLab is checking…',
      merged: 'This merge request is merged.',
      closed: 'This merge request is closed.',
      squash: 'Squash commits',
      strategy: 'How to merge',
      strategies: {
        merge: 'Merge commit',
        squash: 'Squash commit',
        rebase: 'Rebase and fast-forward',
        rebaseMerge: 'Rebase, then merge commit'
      },
      messageSubject: 'Commit subject',
      messageBody: 'Commit message',
      messageReset: 'Reset the message',
      openWeb: 'Open on the web',
      openToResolve:
        'Open it on the web to resolve the conflicts. A rebase happens when you merge.',
      removeBranch: 'Delete the source branch',
      whenPipeline: 'Merge when the pipeline succeeds',
      button: 'Merge',
      buttonAuto: 'Merge when ready',
      merging: 'Merging…',
      confirmTitle: 'Merge this request?',
      confirmBody: (source: string, target: string) =>
        `Kensa asks GitLab to merge ${source} into ${target}. GitLab refuses if the branch changed since you looked.`,
      confirm: 'Merge',
      conflicts: 'This merge request has conflicts with its target branch.',
      rebase: 'Rebase',
      rebasing: 'Rebasing…',
      resolve: 'Resolve in GitLab',
      conflictHint:
        'Rebase works when the changes do not overlap. If they do, GitLab opens its conflict editor.',
      blockers: {
        mergeable: 'Ready to merge',
        checking: 'GitLab is checking mergeability',
        unchecked: 'GitLab is checking mergeability',
        preparing: 'GitLab is preparing the merge request',
        ci_must_pass: 'The pipeline must pass first',
        ci_still_running: 'The pipeline is still running',
        not_approved: 'It needs more approvals',
        discussions_not_resolved: 'Threads must be resolved',
        draft_status: 'It is marked as a draft',
        conflict: 'It has merge conflicts',
        need_rebase: 'It needs a rebase',
        blocked_status: 'Another merge request blocks it',
        branch_protection: 'Branch protection rules are not met yet',
        requested_changes: 'A reviewer requested changes',
        jira_association_missing: 'It needs a linked issue',
        external_status_checks: 'External checks have not passed',
        merge_request_blocked: 'Another merge request blocks it',
        not_open: 'It is not open',
        security_policy_violations: 'A security policy blocks it'
      }
    }
  },
  review: {
    fileDraft: 'file',
    thread: 'Thread',
    resolvedThread: 'Resolved thread',
    suggestion: {
      title: 'Suggested change',
      apply: 'Apply suggestion',
      applying: 'Applying…',
      applied: 'Applied',
      failed: 'Could not apply the suggestion',
      message: (path: string) => `Apply suggestion to ${path}`,
      tool: 'Suggest a change'
    },
    activity: 'Activity',
    orderToggle: (latestFirst: boolean) =>
      latestFirst
        ? 'Showing latest first. Click for oldest first.'
        : 'Showing oldest first. Click for latest first.',
    noActivity: 'Nothing has happened here yet.',
    resolvedLine: (name: string) => `${name} resolved a thread`,
    showThread: 'Show the thread',
    filters: { everything: 'Everything', comments: 'Comments', openThreads: 'Open threads' },
    placeholder: 'Leave a comment… (Enter to send)',
    replyPlaceholder: 'Reply… (Enter to send)',
    autoMerge: 'Auto-merge',
    autoMergeHint:
      "Uses GitLab's auto-merge: it merges once the pipeline succeeds and the rules pass.",
    autoMergeUnavailable: 'Auto-merge needs a pipeline that is still running.',
    autoMergeFailed: 'Could not change auto-merge',
    showComment: 'Show it in the diff',
    sentAs: (host: string, count: number, summary: boolean) => {
      const parts = [
        count > 0 ? `${count} draft ${count === 1 ? 'note' : 'notes'}` : '',
        summary ? 'a summary' : ''
      ].filter(Boolean);
      return parts.length > 0
        ? `Sent to ${host} as one review: ${parts.join(' and ')}`
        : `Sent to ${host} as one review`;
    },
    approveNow: 'Approve',
    approved: 'Approved',
    takeBackApproval: 'Take back your approval',
    cannotApprove: 'You cannot approve this one. It may be yours, or you lack the role for it.',
    pendingCount: (count: number) => `${count} pending`,
    pendingTitle: (count: number) => `${count} pending ${count === 1 ? 'comment' : 'comments'}`,
    discardAll: 'Discard all',
    general: 'General',
    addToReview: 'Add to review',
    commentNow: 'Comment now',
    reply: 'Reply now',
    searchEmoji: 'Search emoji',
    noEmoji: 'No emoji match.',
    reactFailed: 'Could not change the reaction',
    like: 'Like',
    addReaction: 'Add a reaction',
    editFailed: 'Could not edit the comment',
    deleteFailed: 'Could not delete the comment',
    copyText: 'Copy text',
    copyLink: 'Copy link',
    edit: 'Edit',
    delete: 'Delete',
    deleteTitle: 'Delete this comment?',
    deleteBody: 'It is removed for everyone on the merge request. This cannot be undone.',
    pending: 'Pending',
    moreContext: (lines: number) => `Show ${lines} lines either side`,
    lessContext: 'Show less',
    deleteDraft: 'Discard this comment',
    resolve: 'Resolve',
    unresolve: 'Reopen thread',
    failed: 'GitLab could not finish that',
    submitReview: 'Submit review',
    submitTitle: 'Submit your review',
    submitBody: (count: number) =>
      count === 0
        ? 'You have no pending comments. Add a summary or approve.'
        : count === 1
          ? 'GitLab sends your 1 pending comment to everyone at once.'
          : `GitLab sends your ${count} pending comments to everyone at once.`,
    summaryPlaceholder: 'A summary for the author (optional). Ctrl+Enter sends.',
    decisions: {
      comment: 'Comment',
      commentHint: 'Send without changing your reviewer state.',
      approve: 'Approve',
      approveHint: 'Counts towards the approvals this merge request needs.',
      requestChanges: 'Request changes',
      requestChangesHint:
        'Sets your reviewer state in GitLab and takes back an earlier approval. Needs a GitLab that supports it.',
      approveWithSuggestions: 'Approve with suggestions',
      approveWithSuggestionsHint: 'Approves, and tells the author there is something to improve.',
      waitForAuthor: 'Wait for author',
      waitForAuthorHint:
        'Sets your vote to waiting for the author and takes back an earlier approval.',
      reject: 'Reject',
      rejectHint: 'A stronger no than waiting. It stays until you change or reset your vote.'
    },
    submit: 'Submit',
    submitting: 'Submitting…'
  },
  editor: {
    placeholder: 'Write in markdown, or drop a file here.',
    bold: 'Bold',
    italic: 'Italic',
    code: 'Code',
    bulletList: 'Bulleted list',
    numberedList: 'Numbered list',
    quote: 'Quote',
    table: 'Insert a table',
    attach: 'Attach a file',
    mention: 'Mention someone',
    mentionHeading: 'People',
    uploading: 'Uploading…',
    uploadFailed: 'Could not upload the file',
    imageUnavailable: 'Image unavailable',
    editorGone: 'The editor closed before the upload finished',
    tableTools: {
      label: 'Table tools',
      rowAbove: 'Add a row above',
      rowAboveShort: 'Above',
      rowBelow: 'Add a row below',
      rowBelowShort: 'Below',
      columnBefore: 'Add a column to the left',
      columnBeforeShort: 'Left',
      columnAfter: 'Add a column to the right',
      columnAfterShort: 'Right',
      deleteRow: 'Delete this row',
      rowShort: 'Row',
      deleteColumn: 'Delete this column',
      headerRow: 'Turn the header row on or off',
      headerShort: 'Header',
      image: 'Put a picture in this cell',
      imageShort: 'Picture',
      deleteTable: 'Delete the table'
    }
  },
  uploads: {
    unsupported: (host: string) => `${host} does not take files from Kensa yet.`,
    tooBig: (mb: number) => `That file is too big. The limit here is ${mb} MB.`,
    uploadingNamed: (names: string[]) =>
      names.length === 1 ? `Uploading ${names[0]}…` : `Uploading ${names.length} files…`,
    githubOff:
      'GitHub has no API for attachments. Kensa can store the file in your repository instead.',
    githubAsk:
      'GitHub has no API for attachments. Kensa can store the file in a branch of your repository instead, and link to it. People who read the comment need access to the repository.',
    githubEnable: 'Store uploads in the repository',
    githubDismiss: 'Not now',
    githubBranch: (branch: string) => `Files go to the ${branch} branch under kensa/.`,
    dropHere: 'Drop to attach',
    shellOnly: 'Choose a file in the Kensa app.'
  },
  fileComments: {
    action: 'Comment on file',
    shortcutHint: 'Comment on the whole file',
    placeholder: 'Comment on the whole file…',
    on: (path: string) => `on ${path}`,
    section: 'File comments',
    failed: 'Could not comment on the file'
  },
  lightbox: {
    title: 'Image',
    previous: 'Previous image',
    next: 'Next image',
    full: 'Full size',
    fit: 'Fit',
    download: 'Download',
    copyLink: 'Copy link',
    close: 'Close',
    copied: 'Link copied',
    copyFailed: 'Could not copy the link',
    saved: 'Saved'
  },
  editorOpen: {
    failed: 'Could not open the editor',
    names: { code: 'VS Code', cursor: 'Cursor', zed: 'Zed', custom: 'your editor' },
    openIn: (name: string) => `Open in ${name}`,
    openFolder: 'Open folder',
    openOnGithub: 'Open on GitHub',
    openOnGitlab: 'Open on GitLab',
    openOnRemote: 'Open on the remote',
    copyPath: 'Copy path',
    openFile: (name: string) => `Open file in ${name}`
  },
  imageDiff: {
    loading: 'Loading the pictures…',
    unavailable:
      'This file could not be previewed. It may be too large. You can still download it.',
    before: 'Before',
    after: 'After',
    slider: 'Drag to compare before and after',
    fade: 'Fade between before and after',
    modes: {
      swipe: 'Swipe',
      side: 'Side by side',
      fade: 'Fade',
      before: 'Before',
      after: 'After'
    },
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    zoomReset: 'Fit to view',
    zoomLevel: (percent: number) => `${percent}%`,
    videoFailed: 'This video cannot be played here. You can still download it.',
    help: 'Keyboard shortcuts',
    helpClose:
      'Keys work while the pointer is over the viewer or it has focus. Esc or ? closes this.'
  },
  media: {
    download: 'Download',
    downloadBefore: 'Download before',
    downloadAfter: 'Download after',
    downloadOne: (side: string) => `Download ${side}`,
    downloading: 'Saving…',
    saved: (name: string, size: string) => `Saved ${name} (${size})`,
    saveFailed: 'Could not save the file.',
    showInFolder: 'Show in folder',
    revision: (label: string) => `at ${label}`,
    tooBig: 'This file is too large to preview. Download it to open it.',
    keysTitle: 'Media shortcuts',
    keys: {
      video: [
        ['Space, K', 'Play or pause'],
        ['← →', 'Back or forward 5 seconds'],
        ['Shift ← →, J L', 'Back or forward 10 seconds'],
        ['↑ ↓', 'Volume'],
        ['M', 'Mute'],
        ['F', 'Full screen'],
        [', .', 'Step one frame when paused'],
        ['0 to 9', 'Jump to 0 to 90 percent'],
        ['< >', 'Slower or faster'],
        ['Home, End', 'Start or end'],
        ['D', 'Download']
      ],
      image: [
        ['← →, [ ]', 'Swipe, side by side, fade, before, after'],
        ['+ −', 'Zoom in or out'],
        ['0', 'Fit to view'],
        ['← ↑ → ↓', 'Move around when zoomed'],
        ['D', 'Download the after picture'],
        ['Shift D', 'Download the before picture']
      ]
    }
  },
  diffView: {
    failedTitle: 'Could not draw this diff',
    failedHint: 'The lines of this file did not fit its changes. The rest of the page still works.',
    patchFailed: 'Could not read this patch.',
    showPatch: 'Show raw patch',
    hidePatch: 'Hide raw patch',
    copyPatch: 'Copy patch',
    patchCopied: 'Patch copied',
    report: 'Report',
    reportCopied: 'Details copied. Paste them into the issue that opens.',
    noPatch: 'The patch of this file is not available.'
  },
  stat: {
    views: {
      implementation: 'Implementation',
      total: 'Total',
      tests: 'Tests'
    },
    categories: {
      changes: 'Implementation',
      tests: 'Tests',
      dependencies: 'Dependencies',
      generated: 'Generated',
      binaries: 'Binaries'
    },
    files: (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`,
    biggest: 'Biggest changes',
    switchTo: (name: string) => `Click to switch to ${name}`,
    onlyOne: 'Every changed file counts as implementation.',
    alsoFilter: 'Also filter the Changes tab',
    alsoFilterHint: 'Show only the files that the line count is showing.',
    aria: (view: string, added: number, removed: number) =>
      `${view}: ${added} lines added, ${removed} lines removed`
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
  onboarding: {
    dry: 'Preview: nothing is saved',
    cannotMaximise: 'The window stays this size during setup',
    back: 'Back',
    continue: 'Continue',
    working: 'Working…',
    welcome: {
      title: 'Review code, not notifications.',
      body: 'Every review request from GitLab and GitHub in one list. Risky files come first, so your time goes where a bug would hurt.',
      start: 'Get started'
    },
    connect: {
      eyebrow: '1 of 5 · Connect',
      title: 'Connect a host',
      subtitle:
        'Kensa talks to your host directly from this computer. There is no Kensa server in between. Connect one now and add more later.',
      providers: { gitlab: 'GitLab', github: 'GitHub', azure: 'Azure DevOps' },
      addAnother: 'Connect another host',
      githubHint: 'Needs read access to pull requests and repository contents.',
      organisation: 'Organisation',
      organisationHint: 'The name in dev.azure.com/your-organisation.',
      azureHint: 'Needs Code, Pull Request Threads and Work Items, read and write.',
      host: (kind: string) =>
        kind === 'github' ? 'GitHub' : kind === 'azure' ? 'Azure DevOps' : 'GitLab',
      hosted: { self: 'Self-managed', com: 'GitLab.com' },
      url: 'Instance URL',
      token: 'Personal access token',
      tokenHint: 'Needs the api scope. Saved in your system keychain.',
      ca: 'Custom CA (optional)',
      caPlaceholder: 'A .pem file, for a private certificate authority',
      browse: 'Browse',
      connect: 'Connect',
      signedInAs: (name: string) => `Signed in as ${name}`,
      checking: 'Checking the connection…',
      reached: (host: string, ms: number) => `Reached ${host} in ${ms} ms`,
      tls: (how: string) => `TLS verified with ${how}`,
      version: (version: string, edition: string) =>
        `GitLab ${version}${edition ? `, ${edition}` : ''}`,
      scopes: (list: string) => `Scopes: ${list}`,
      expires: (date: string) => `expires ${date}`,
      neverExpires: 'does not expire'
    },
    repos: {
      eyebrow: '2 of 5 · Repositories',
      title: 'Find your local clones',
      subtitle:
        'Point Kensa at the folders where you keep code. It matches each clone to its project, so you can open a review in your clone and see your unpushed commits.',
      addFolder: 'Add folder',
      pick: 'Choose a folder with your clones',
      remove: 'Remove folder',
      searching: 'Looking for clones…',
      none: 'No clones found in these folders.',
      local: 'local',
      skip: 'Skip',
      add: (count: number) => `Add ${count} ${count === 1 ? 'repository' : 'repositories'}`
    },
    preferences: {
      eyebrow: '3 of 5 · Preferences',
      title: 'Make it yours',
      subtitle: 'You can change any of this later in Settings.',
      theme: 'Theme',
      diffs: 'Diffs',
      editor: 'Open files in',
      editorHint: 'Used by Open in editor. It must be on your PATH.'
    },
    alerts: {
      eyebrow: '4 of 5 · Alerts and AI',
      title: 'Alerts and AI',
      subtitle: 'Both are optional. Every switch here is also in Settings.',
      notify: 'Tell me about',
      aiTitle: 'Use AI in reviews',
      aiHint: 'Bring your own model for guides and summaries. Off until you turn it on.',
      aiNext: 'Pick the model and add a key later under Settings, AI.'
    },
    intro: {
      title: 'Welcome to Kensa',
      skip: 'Skip intro'
    },
    flags: {
      eyebrow: '5 of 5 · Flags',
      title: 'Choose what gets flagged',
      subtitle:
        'Flags put the files that need a careful read at the top of a review: auth code, migrations, CI changes. Turn off any that do not matter to you.',
      finish: 'Finish'
    },
    ready: {
      title: "You're all set.",
      body: (hosts: number, repos: number) =>
        `Connected to ${hosts} ${hosts === 1 ? 'host' : 'hosts'} with ${repos} local ${repos === 1 ? 'repo' : 'repos'}. Loading your review requests now.`,
      open: 'Open my inbox'
    },
    runAgain: 'Run setup again',
    devFlag: 'onboarding'
  },
  clone: {
    title: 'Clone a repository',
    description:
      'Pick one from a connected host, or paste an address. Kensa adds it to your local repos.',
    host: 'Host',
    search: 'Search your repositories',
    searching: 'Searching…',
    owner: 'Account or organisation',
    ownerLabel: 'Owner',
    allOwners: (count: number) => `All ${count} organisations`,
    none: 'No repositories found.',
    address: 'Address',
    folder: 'Clone into',
    folderPlaceholder: 'A folder for your code',
    browse: 'Browse',
    pickFolder: 'Choose where to clone',
    clone: 'Clone',
    cloning: 'Cloning…',
    open: 'Clone a repository'
  },
  mrList: {
    open: 'Open',
    merged: 'Merged',
    closed: 'Closed',
    loading: 'Loading…',
    empty: 'Nothing here.',
    loadFailed: 'Could not load merge requests.'
  },
  gitChecks: {
    ops: { commit: 'Commit', push: 'Push', pull: 'Pull' },
    running: {
      commit: 'Committing…',
      push: 'Pushing…',
      pull: 'Pulling…',
      stoppedHint: 'Hooks can take a while. Kensa waits as long as they keep printing.'
    },
    waiting: 'Waiting for output…',
    showOutput: 'Show output',
    hideOutput: 'Hide output',
    elapsed: (time: string) => `${time} elapsed`,
    took: (time: string) => `took ${time}`,
    outcome: {
      passed: { commit: 'Committed', push: 'Pushed', pull: 'Up to date' },
      cancelled: 'Cancelled. Hooks that were running were stopped.',
      timedOut: (seconds: number) =>
        seconds >= 60
          ? `Stopped: nothing was printed for ${Math.round(seconds / 60)} min. A hook may be stuck.`
          : `Stopped: nothing was printed for ${seconds} s. A hook may be stuck.`,
      failed: 'Failed',
      exit: (code: number) => `exit code ${code}`,
      couldNotStart: 'Git could not start'
    },
    kinds: {
      hook: {
        title: (hook: string | null, op: string) =>
          hook ? `The ${hook} hook stopped this ${op}` : `A hook stopped this ${op}`,
        body: {
          commit: 'The commit was not made. Your message is kept in the box.',
          push: 'Nothing was pushed.',
          pull: 'The pull did not finish.'
        }
      },
      rejected: {
        title: 'The remote has newer commits',
        body: 'Someone pushed to this branch after you last pulled. Pull their commits first, then push again.'
      },
      noUpstream: {
        title: 'This branch is not on the remote yet',
        body: 'Git does not know where to push it. Set the upstream: the branch is published and tracked from then on.'
      },
      auth: {
        title: 'The remote did not accept your sign-in',
        body: 'Git could not authenticate. Check the token or SSH key that your Git credential manager holds for this remote, then try again.'
      },
      protected: {
        title: 'The branch is protected',
        body: 'The remote does not allow a direct push to this branch. Push to a new branch and open a pull request instead.'
      },
      conflict: {
        title: 'The changes conflict',
        body: 'Git could not combine the two sets of changes. Kensa stopped it, so the repository is as it was.'
      },
      diverged: {
        title: 'Both sides have new commits',
        body: 'A fast-forward is not possible. Pulling with rebase puts your commits on top of theirs.'
      },
      nothingToCommit: {
        title: 'There is nothing to commit',
        body: 'No staged changes were found. Stage a file and try again.'
      },
      identity: {
        title: 'Git does not know who you are',
        body: 'Git needs a name and an email for the commit. Run these once in a terminal, with your own details:'
      },
      lock: {
        title: 'Another git command is running',
        body: 'Git keeps a lock file while it works. Close other tools that use this repo. If none is running, a crash left the file behind and it can be deleted: .git/index.lock'
      },
      network: {
        title: 'The remote could not be reached',
        body: 'Check your network or VPN, then try again.'
      },
      other: {
        title: 'Git could not finish this',
        body: 'Read the output below. The first line with "error" or "fatal" usually says why.'
      }
    },
    identityCommands:
      'git config --global user.name "Your Name"\ngit config --global user.email "you@example.com"',
    missingCommand: (name: string) =>
      `The hook could not find “${name}”. Kensa runs hooks with your saved PATH. If you installed it after Kensa started, restart Kensa. If it is installed per project, check the hook script.`,
    steps: 'Steps',
    problems: (errors: number, warnings: number) =>
      `${errors} ${errors === 1 ? 'error' : 'errors'}${warnings > 0 ? `, ${warnings} ${warnings === 1 ? 'warning' : 'warnings'}` : ''}`,
    openAt: 'Open in editor',
    hookChanged: (count: number) =>
      `The hooks changed ${count} ${count === 1 ? 'file' : 'files'} that were staged. The staged version is the old one.`,
    actions: {
      rerun: 'Run again',
      cancel: 'Cancel',
      copyOutput: 'Copy output',
      copied: 'Copied',
      close: 'Close',
      collapse: 'Collapse',
      expand: 'Expand',
      stageAndRerun: (count: number) =>
        `Stage ${count} changed ${count === 1 ? 'file' : 'files'} and run again`,
      skipHooks: 'Skip hooks once…',
      pullThenPush: 'Pull and push again',
      pullRebaseThenPush: 'Pull with rebase and push again',
      pullRebase: 'Pull with rebase',
      setUpstream: 'Set upstream and push',
      forceLease: 'Force push with lease…',
      openPullRequest: 'Open in browser',
      raiseTimeout: 'Change the time limit',
      explain: 'Explain and suggest a fix',
      explaining: 'Reading the output…',
      explainAgain: 'Explain again'
    },
    confirm: {
      skipTitle: (op: string) => `Skip the hooks for this ${op}?`,
      skipBody: (op: string, hooks: string[]) =>
        `Git will run this ${op} with --no-verify. ${hooks.length > 0 ? `These hooks are skipped: ${hooks.join(', ')}. ` : ''}Checks that your team or CI runs later can still fail. Next time the hooks run again.`,
      skipConfirm: 'Skip hooks',
      forceTitle: 'Force push with lease?',
      forceBody:
        'This replaces the remote branch with yours. Git refuses if someone pushed after your last fetch, so their work cannot be lost by accident. Other people who use this branch will have to update theirs.',
      forceConfirm: 'Force push',
      cancel: 'Cancel'
    },
    pushed: {
      commits: (count: number, remote: string, branch: string) =>
        count > 0
          ? `Pushed ${count} ${count === 1 ? 'commit' : 'commits'} to ${remote}/${branch}.`
          : `Pushed ${remote}/${branch}. It was already up to date.`,
      newBranch: 'This is a new branch on the remote.',
      setUpstream: (remote: string, branch: string) => `${branch} now tracks ${remote}/${branch}.`
    },
    committed: (sha: string) => `Committed ${sha}.`,
    after: {
      title: 'After the commit',
      hint: 'These hooks ran after the commit was made. They cannot stop it.'
    },
    ai: {
      written: (model: string) => `Written by ${model}`,
      failed: 'Could not get an explanation',
      copy: 'Copy',
      copied: 'Copied'
    },
    popover: {
      button: 'Checks',
      title: 'Hooks and checks',
      none: 'This repo has no hooks. Commit and push run straight away.',
      beforeCommit: 'Before a commit',
      beforePush: 'Before a push',
      afterCommit: 'After a commit',
      other: 'Other hooks',
      notExecutable: 'Not executable, so git skips it',
      lintStaged: 'lint-staged runs on the staged files',
      preCommitIds: (ids: string[]) =>
        `pre-commit framework: ${ids.slice(0, 8).join(', ')}${ids.length > 8 ? '…' : ''}`,
      panel: 'Show the checks panel',
      panelAlways: 'Always',
      panelFailure: 'Only on failure',
      skipDefault: 'Skip hooks for this repo',
      skipDefaultHint:
        'Runs every commit and push with --no-verify. Turn this on only if you run the checks yourself.',
      settings: 'More in Settings'
    },
    notify: {
      done: { commit: 'Commit finished', push: 'Push finished', pull: 'Pull finished' },
      failed: { commit: 'Commit failed', push: 'Push failed', pull: 'Pull failed' }
    },
    settings: {
      title: 'Hooks and checks',
      hint: 'What Kensa does when a commit or push runs your hooks.',
      timeout: 'Stop a hook that prints nothing for',
      timeoutHint: 'A hook that keeps printing is never stopped. 0 means never.',
      minutes: 'min',
      noVerify: 'Skip hooks by default',
      noVerifyHint:
        'Runs every commit and push with --no-verify. Hooks exist to catch problems, so leave this off unless you run the checks another way.',
      panel: 'Show the checks panel',
      panelHint: 'While a commit or push runs. A failure always shows it.',
      always: 'Always',
      failure: 'Only on failure',
      pushSound: 'Play a sound when a push succeeds',
      pushSoundHint:
        'Pushes that run checks can take a minute, so you can look away. It uses the sound chosen under Notifications and stays quiet while paused or in quiet hours.',
      soundOff: 'Off',
      soundChecks: 'When checks ran',
      soundAlways: 'Every push'
    }
  },
  localRepo: {
    fileMoved: (from: string, to: string) => `Moved from ${from} to ${to} with no other changes.`,
    section: 'Local repositories',
    add: 'Add local repository',
    addEllipsis: 'Add local repository…',
    pickTitle: 'Choose a git repository',
    remove: 'Remove from Kensa',
    more: 'Repository options',
    errorTitle: 'Could not add the repository',
    actionFailed: 'Git could not finish that',
    tabs: { changes: 'Changes', history: 'History', branches: 'Branches', preview: 'Preview' },
    preview: {
      noBranch: 'Check out a branch to preview what a push and a request would show.',
      against: (base: string) => `Compared with ${base}`,
      noBase: 'No base branch was found, so there is nothing to compare with.',
      pushTitle: 'Push',
      nothingToPush: 'Everything on this branch is on the host already.',
      notPublished: (count: number) =>
        `Not on the host yet. A push publishes the branch with ${count} ${count === 1 ? 'commit' : 'commits'}.`,
      willPush: (count: number, upstream: string) =>
        `${count} ${count === 1 ? 'commit goes' : 'commits go'} to ${upstream}.`,
      uncommitted: (count: number) =>
        `${count} uncommitted ${count === 1 ? 'change is' : 'changes are'} not part of a push.`,
      requestTitle: 'Request',
      summary: (commits: number, files: number) =>
        `${commits} ${commits === 1 ? 'commit' : 'commits'} changing ${files} ${files === 1 ? 'file' : 'files'}.`,
      behind: (count: number, base: string) =>
        `${count} ${count === 1 ? 'commit' : 'commits'} on ${base} are not in this branch yet.`,
      flagsTitle: 'Flags',
      noFlags: 'No flag rule matches these changes.',
      fileCount: (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`,
      open: 'Open a request…',
      reviewRun: 'Review changes with AI',
      reviewIntro: (branch: string, base: string) =>
        `Changes of the branch ${branch} compared with ${base}. They are not on the host yet.`
    },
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
      nothingToPush: 'Nothing to push',
      nothingToPull: 'Nothing to pull',
      createPr: 'Create pull request',
      noRemote: 'This repo has no remote to open a pull request on.',
      behind: (count: number) => `${count} behind`,
      ahead: (count: number) => `${count} ahead`
    },
    branches: {
      command: 'Compare branches with their base',
      title: 'Branches',
      refresh: 'Refresh branches',
      refreshing: 'Refreshing…',
      empty: 'This repository has no branches yet. Make a commit first.',
      noMatches: 'No branches match these filters.',
      loading: 'Reading branches…',
      pick: 'Pick a branch to see everything it changes at once.',
      detached: 'HEAD is detached, so no branch is checked out.',
      noBase: 'No main or master branch was found, so branches cannot be compared.',
      noBaseRow: 'No base',
      sort: { label: 'Sort', recent: 'Recent', changes: 'Most changes', ahead: 'Most ahead' },
      hideMerged: 'Hide merged',
      hideRemote: 'Hide remote-tracking',
      showMore: (rest: number) => `Show more (${rest} left)`,
      showing: (shown: number, total: number) => `${shown} of ${total} branches`,
      merged: 'Merged',
      current: 'Current',
      remote: 'Remote',
      against: (base: string) => `Compared with ${base}`,
      ahead: (count: number) => `${count} ahead`,
      behind: (count: number) => `${count} behind`,
      lastCommit: (author: string, when: string) => `${author} · ${when}`,
      history: 'Show branch history',
      diffTitle: (name: string, base: string) => `${name} against ${base}`,
      loadingDiff: 'Reading the changes…',
      noChanges: 'This branch adds nothing to its base.',
      filterFiles: 'Filter files…',
      noFiles: 'No files match.'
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
      workItems: {
        label: 'Work items',
        add: 'Link a work item',
        remove: (id: number) => `Unlink work item ${id}`,
        fromBranch: 'The branch name mentions this work item.'
      },
      stagesAll: (count: number) =>
        `Nothing is staged, so this commits all ${count} ${count === 1 ? 'change' : 'changes'}.`,
      summary: 'Summary (required)',
      description: 'Description',
      coAuthors: 'Co-authors',
      addCoAuthor: 'Add co-author',
      findPerson: 'Name, username or email…',
      searching: 'Searching your hosts…',
      inRepo: 'In this repo',
      onHosts: 'On your hosts',
      addTyped: (person: string) => `Add ${person}`,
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
      workItems: {
        title: 'Work items',
        link: 'Link to work item',
        linkTitle: 'Link to a work item',
        pushed: 'The commit is pushed, so the link is saved on the work item.',
        unpushed:
          'The commit is not pushed yet, so Azure cannot link it. #id is added to the message instead, and Azure links it when you push.',
        pushFirst: 'Push this commit to link it, or write #id in its message.',
        unlink: (key: string) => `Unlink ${key}`,
        fromMessage: 'Named in the commit message'
      },
      editTitle: 'Edit commit message',
      editBody:
        'Changes the message of your last commit. It has not been pushed, so nobody else has it.',
      editSave: 'Save message',
      menu: {
        copyHash: 'Copy commit hash',
        copyMessage: 'Copy message',
        editMessage: 'Edit message…',
        linkWorkItem: 'Link to work item…',
        undo: 'Undo this commit (keep the changes)',
        compare: 'Compare with HEAD…',
        branchHere: 'Create branch here…',
        checkout: 'Check out this commit…',
        cherryPick: 'Cherry-pick onto this branch…',
        revert: 'Revert this commit…',
        reset: 'Reset branch to here',
        resetSoft: 'Soft: keep changes staged',
        resetMixed: 'Mixed: keep changes unstaged',
        resetHard: 'Hard: discard all changes…'
      },
      search: 'Search by message, author, hash or branch',
      fetch: 'Fetch',
      fetching: 'Fetching…',
      fetchHint: 'Download what others have pushed, so their commits show here.',
      jumpToHead: 'Jump to the commit you are on',
      noMatch: 'No commits match.',
      filters: {
        title: 'Filter the history',
        button: 'Filters',
        message: 'Message',
        messagePlaceholder: 'Words in the message',
        author: 'Author',
        authorPlaceholder: 'Name or email',
        path: 'File',
        pathPlaceholder: 'src/app.ts',
        pathHint: 'Follows the file across renames.',
        since: 'From',
        until: 'To',
        scope: 'Branches',
        scopeAll: 'All branches',
        scopeCurrent: 'This branch',
        clear: 'Clear filters',
        chip: {
          query: (value: string) => `Message: ${value}`,
          author: (value: string) => `Author: ${value}`,
          path: (value: string) => `File: ${value}`,
          since: (value: string) => `From ${value}`,
          until: (value: string) => `To ${value}`,
          scope: 'This branch only'
        },
        remove: (label: string) => `Remove filter ${label}`,
        fileHistory: 'Show history of this file'
      },
      actions: {
        cancel: 'Cancel',
        dirty:
          'You have uncommitted changes. Commit or stash them first, so nothing gets mixed up.',
        checking: 'Checking…',
        revert: {
          title: (sha: string) => `Revert ${sha}?`,
          body: 'Adds a new commit that undoes this one. History is not rewritten, so it is safe on a pushed commit.',
          files: (count: number) =>
            count === 1 ? 'Changes back 1 file' : `Changes back ${count} files`,
          merge:
            'This is a merge. The revert keeps the first parent, the branch it was merged into.',
          conflicts: 'Later changes touch the same lines, so the revert would conflict in:',
          unchecked:
            'This version of git cannot check for conflicts first. A conflict is undone, so nothing is left half done.',
          confirm: 'Revert'
        },
        cherryPick: {
          title: (sha: string) => `Cherry-pick ${sha}?`,
          body: (branch: string) =>
            `Applies this commit's changes as a new commit on ${branch}. A conflict is undone, so nothing is left half done.`,
          confirm: 'Cherry-pick'
        },
        branch: {
          title: 'Create a branch here',
          body: (sha: string) => `Starts a branch at ${sha} and switches to it.`,
          name: 'Branch name',
          placeholder: 'fix-login-redirect',
          confirm: 'Create branch'
        },
        checkout: {
          title: (sha: string) => `Check out ${sha}?`,
          body: 'Looks at this commit with no branch, which git calls a detached HEAD. Commits made there belong to no branch until you start one.',
          confirm: 'Check out'
        },
        reset: {
          title: (sha: string) => `Reset to ${sha}`,
          mode: 'How to reset',
          soft: 'Soft',
          mixed: 'Mixed',
          hard: 'Hard',
          softBody: 'The branch moves. Everything the dropped commits changed stays staged.',
          mixedBody: 'The branch moves. The changes stay in your files, unstaged.',
          hardBody:
            'The branch moves and your files match it. The changes of the dropped commits are gone.',
          dropped: (count: number) =>
            count === 0
              ? 'Nothing to drop. The branch is already here.'
              : count === 1
                ? 'Drops 1 commit from this branch.'
                : `Drops ${count} commits from this branch.`,
          lostChanges: 'You have uncommitted changes. A hard reset throws them away.',
          understand: 'I understand this cannot be undone',
          offBranch:
            'This commit is not on the branch you are on, so the branch cannot move there.',
          confirm: 'Reset',
          confirmHard: 'Reset and discard',
          pushedTitle: 'Some of these commits are pushed',
          pushedBody: (count: number) =>
            `${count === 1 ? '1 of the commits' : `${count} of the commits`} is on a remote branch. Others may have it. After this you would need a force push to publish the branch, and their copies would no longer match.`,
          pushedConfirm: 'Reset anyway',
          back: 'Back'
        },
        compare: {
          title: (sha: string) => `${sha} compared with HEAD`,
          body: 'What changes from that commit to the one you are on.',
          empty: 'No differences. The two commits hold the same files.',
          loading: 'Comparing…'
        }
      },
      footer: {
        commits: (count: number) =>
          count === 1 ? '1 commit' : `${count.toLocaleString()} commits`,
        notPushed: (count: number) => `${count} not pushed`,
        allPushed: 'All pushed',
        fetched: (age: string | null) =>
          age === null ? 'Never fetched' : age === 'now' ? 'Fetched just now' : `Fetched ${age} ago`
      },
      density: {
        toCompact: 'Show compact rows',
        toComfortable: 'Show comfortable rows'
      },
      moreRefs: (count: number) => `+${count} more`,
      mergeTag: 'Merge commit',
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
    groups: {
      you: 'You',
      accounts: 'Signed in',
      device: 'This device',
      alerts: 'Alerts',
      delivery: 'Delivery',
      look: 'How code looks',
      reviewing: 'While reviewing'
    },
    searchHint: 'Search settings…',
    nav: {
      overview: 'All settings',
      account: 'Account',
      profile: 'Profile',
      notifications: 'Notifications',
      keyboard: 'Keyboard',
      review: 'Review',
      diff: 'Diff and review',
      flagRules: 'Flag rules',
      fileCategories: 'File categories',
      ai: 'AI',
      pullRequests: 'Pull requests',
      issues: 'Issues',
      desktop: 'Desktop',
      privacy: 'Privacy',
      editor: 'Editor and local repos',
      providers: 'Providers',
      connections: 'Accounts & hosts',
      appearance: 'Appearance',
      general: 'General'
    },
    overview: {
      title: 'Settings',
      description:
        'Everything you can change in Kensa. Pick a page, or search for one setting from the command menu.',
      recent: 'Recently changed',
      suggested: 'Suggested',
      noRecent: 'Settings you change will show here.',
      open: 'Open',
      pages: {
        profile: 'Your name, your picture and the accounts you are signed in with.',
        appearance: 'Interface size, density, motion, fonts, and how dates and times read.',
        notifications: 'Which events show a pop-up, a dot or a sound, and when Kensa stays quiet.',
        keyboard: 'Choose a set of shortcuts, and change any single shortcut.',
        diff: 'How changes look, and how a review behaves: layout, theme, font and viewed marks.',
        flags: 'The rules that flag risky changes, such as migrations or edits to CI.',
        categories: 'Which kinds of file are shown, collapsed or hidden.',
        pullRequests: 'What the create pull request dialog fills in, and what it does by default.',
        issues: 'How the Issues page opens, and what deleting an issue asks.',
        ai: 'Bring your own model for guides and summaries. Off until you turn it on.',
        editor:
          'The editor Kensa opens files in, your local clones, and how a branch is checked out.',
        connections: 'GitLab, GitHub and Azure DevOps accounts Kensa reads from',
        general: 'Updates, start at login, the tray, the sidebar and the cache.',
        privacy: 'Hide or blur names and text, so you can share your screen.'
      },
      accounts: (count: number) =>
        count === 0
          ? 'No account connected'
          : `${count} ${count === 1 ? 'account' : 'accounts'} connected`,
      signedInAs: (name: string) => `Signed in as ${name}`,
      alertsOn: (count: number, total: number) => `Pop-ups on for ${count} of ${total} events`,
      quietOn: 'Quiet hours: on',
      quietOff: 'Quiet hours: off',
      soundIs: (volume: number) => (volume === 0 ? 'Sound off' : `Sound volume ${volume}%`),
      presetIs: (name: string) => `Shortcuts: ${name}`,
      customShortcuts: (count: number) =>
        count === 0
          ? 'No custom shortcuts'
          : `${count} custom ${count === 1 ? 'shortcut' : 'shortcuts'}`,
      layoutIs: (name: string) => `Layout: ${name}`,
      themeIs: (name: string) => `Theme: ${name}`,
      fontIs: (size: number) => `Code size: ${size} px`,
      rulesOn: (on: number, total: number) => `${on} of ${total} rules on`,
      categoryCount: (count: number) => `${count} categories`,
      hiddenCount: (count: number) =>
        count === 0 ? 'Nothing hidden' : `${count} ${count === 1 ? 'kind' : 'kinds'} hidden`,
      aiOff: 'AI: off',
      aiOn: (provider: string) => `AI: on · ${provider}`,
      editorIs: (name: string) => `Opens in ${name}`,
      checkoutIs: (name: string) => `Checkout: ${name}`,
      repoCount: (count: number) => `${count} local ${count === 1 ? 'repo' : 'repos'}`,
      trayIs: (on: boolean) => `Close to tray: ${on ? 'on' : 'off'}`,
      updatesIs: (on: boolean) => `Updates: ${on ? 'automatic' : 'by hand'}`,
      versionIs: (version: string) => `Version ${version}`,
      privacyIs: (name: string) => `Private mode: ${name}`,
      scaleIs: (percent: number) => `Size ${percent}%`
    },
    issues: {
      title: 'Issues',
      description: 'How the Issues page opens, and what deleting an issue asks.',
      confirmDelete: 'Ask before deleting an issue',
      noConfirmDelete: 'Deletes without asking',
      confirmDeleteHint:
        'Deleting moves an issue to the recycle bin, so you can turn the question off.',
      openAs: 'Open Issues as',
      openAsHint:
        'The layout the page uses when Kensa starts. Last used keeps the way you left it.',
      openAsOptions: { last: 'Last used', list: 'List', board: 'Board', tree: 'Parent tree' },
      openScope: 'Start with',
      openScopeHint: 'Which issues the page starts from when Kensa starts.',
      openScopeOptions: {
        last: 'Last used',
        assigned: 'Assigned to me',
        sprint: 'Current sprint',
        recent: 'Recently changed',
        created: 'Created by me',
        all: 'All issues'
      },
      openClosed: 'Finished issues',
      openClosedHint: 'Whether done and canceled issues show when Kensa starts.',
      openClosedOptions: { last: 'Last used', show: 'Show', hide: 'Hide' },
      pullRequests: 'Pull request chip',
      pullRequestsHint: 'Show the linked pull requests on rows and cards. Also in the Display menu.'
    },
    privacyTitle: 'Private mode',
    privacyModes: { off: 'Off', blur: 'Blur', hide: 'Hide' },
    search: {
      on: 'On',
      off: 'Off'
    },
    appearance: {
      title: 'Appearance',
      description: 'Size, spacing, motion, fonts and how dates read, everywhere in Kensa.',
      nav: 'Appearance',
      displayGroup: 'Display',
      scale: 'Interface size',
      scaleHint:
        'Zoom the whole app from 90% to 125%. Ctrl or Cmd with = and - change it, with 0 to reset.',
      scaleValue: (percent: number) => `${percent}%`,
      density: 'Density',
      densityHint: 'Compact makes rows in lists and tables shorter, so more fit on screen.',
      densities: { comfortable: 'Comfortable', compact: 'Compact' },
      motion: 'Reduce motion',
      motionHint: 'Cut down animations. System follows the setting of your operating system.',
      motions: { system: 'Follow system', on: 'On', off: 'Off' },
      fontsGroup: 'Fonts',
      uiFont: 'Interface font',
      uiFontHint: 'Geist, or the font your operating system uses for its own windows.',
      uiFonts: { geist: 'Geist', system: 'System font' },
      monoFont: 'Code font',
      monoFontHint:
        'A font family for code, diffs and hashes, such as "JetBrains Mono". Leave it empty for Geist Mono.',
      monoFontPlaceholder: 'Geist Mono',
      datesGroup: 'Dates and times',
      dateFormat: 'Show dates as',
      dateFormatHint:
        'How ages show in lists and on comments. A date inside a sentence changes too.',
      dateFormats: { relative: 'Relative (2 d)', absolute: 'Date and time', both: 'Both' },
      timeFormat: 'Clock',
      timeFormatHint: 'The clock for dates and times. Automatic follows your system.',
      timeFormats: { auto: 'Automatic', '12': '12-hour', '24': '24-hour' },
      writingGroup: 'Writing',
      spellcheck: 'Check spelling',
      spellcheckHint: 'Underline misspelt words in text fields and comment boxes.'
    },
    shell: {
      startGroup: 'Startup',
      startPage: 'Start page',
      startPageHint: 'The screen Kensa opens on.',
      startPages: { inbox: 'Review requests', issues: 'Issues', last: 'Where I left off' },
      commandLearning: 'Learn from what I pick in the command menu',
      commandLearningHint:
        'Kensa remembers which commands you use, on this computer only, and lists them first. Turn it off to stop remembering and to ignore what it knows.',
      commandReset: 'Reset learned ranking',
      commandResetHint: 'Forget what the command menu learned.',
      commandResetButton: 'Reset',
      tabs: 'Tabs',
      tabsHint:
        'Keep open requests, issues and local repositories in a tab strip. The search bar becomes a search icon.',
      sidebarCollapsed: 'Start with the sidebar hidden',
      sidebarCollapsedHint:
        'The sidebar is closed when Kensa opens. Press the sidebar key to show it.',
      sidebarPeek: 'Peek at the sidebar on hover',
      sidebarPeekHint:
        'With the sidebar hidden, point at the left edge of the window to slide it over the page. It hides again when you move away.',
      windowGroup: 'Window',
      alwaysOnTop: 'Keep the window on top',
      alwaysOnTopHint: 'Kensa stays above other windows.',
      safetyGroup: 'Safety',
      confirmDestructive: 'Ask before destructive actions',
      confirmDestructiveHint:
        'Show a question before a discard or a delete. Off makes these actions run at once.',
      dataGroup: 'Your settings',
      export: 'Export settings',
      exportHint: 'Save your settings as a JSON file. Accounts, tokens and caches are not in it.',
      exportButton: 'Export…',
      exported: (count: number) => `Exported ${count} settings`,
      import: 'Import settings',
      importHint: 'Load a settings file made by Export. It replaces the settings it contains.',
      importButton: 'Import…',
      imported: (count: number) => `Imported ${count} settings`,
      importFailed: 'That file is not a Kensa settings file.',
      reset: 'Reset all settings',
      resetHint: 'Put every setting back to its default. Accounts and local repositories stay.',
      resetButton: 'Reset…',
      resetTitle: 'Reset all settings?',
      resetBody: 'Every setting goes back to its default. This cannot be undone.',
      resetConfirm: 'Reset settings',
      resetDone: 'Settings reset',
      cancel: 'Cancel'
    },
    ai: {
      title: 'AI',
      description: 'Bring your own model. Kensa asks it only when you press a button for it.',
      enable: 'Use AI in reviews',
      enableHint: 'Off until you turn it on. Each feature below has its own switch.',
      provider: 'Where the model runs',
      providerHint: 'An API with your own key, or a coding agent you already use.',
      providers: {
        anthropic: 'Anthropic API',
        openai: 'OpenAI-compatible API',
        'claude-code': 'Claude Code',
        codex: 'Codex'
      },
      agent: 'Agent on this computer',
      agentFound: (version: string) =>
        `Found${version ? ` · ${version}` : ''}. It runs read-only in an empty folder.`,
      agentMissing: 'Not found on your PATH. Install it and sign in there, then come back.',
      key: 'API key',
      keySaved:
        'Saved in your system keychain. It never leaves this computer except to the model service.',
      keyNeeded: 'Paste a key. It goes in your system keychain.',
      keyOptional: 'Optional for a local model. Paste one if your endpoint asks for it.',
      saveKey: 'Save key',
      removeKey: 'Remove',
      baseUrl: 'Endpoint',
      baseUrlHint:
        'Any service that speaks the OpenAI chat API: OpenAI, OpenRouter, a local Ollama, your own gateway.',
      model: 'Model',
      modelHint: 'The name your service gives the model.',
      modelAgentHint: "Leave empty to use the agent's own default.",
      otherModel: 'Another model…',
      modelPlaceholder: 'Model name',
      modelDefault: 'Default',
      structured: 'Structured output',
      structuredHint:
        'How Kensa asks for answers it must read, such as the guide, the review and the pull request text. Automatic uses what your provider enforces: a tool call, a JSON schema or the schema flag of an agent. Prompt only asks in words, for a provider that misbehaves.',
      structuredOptions: { automatic: 'Automatic', prompt: 'Prompt only' },
      test: 'Test it',
      testHint: 'Sends one short question and shows the answer.',
      testing: 'Asking…',
      testOk: (reply: string) => `It answered: ${reply}`,
      testButton: 'Send a test',
      testSystem: 'You answer in as few words as you can.',
      testPrompt: 'Reply with the single word OK.',
      autoGuide: 'Draft guides automatically',
      autoGuideHint:
        'Writes the guide when a request arrives (or only when you open it, if you pick that), and edits it when the request is pushed to. An edit sends only the new push, so it costs much less than a fresh draft. This uses your model, so it costs tokens.',
      autoOptions: {
        off: 'Off',
        open: 'When I open a request',
        review: 'Requests I review',
        all: 'Every open request'
      },
      features: {
        guide: {
          title: 'Guided review',
          hint: 'Drafts review steps from the commits and the diff. Without AI, the steps are the commits.'
        },
        summary: {
          title: 'Merge request summary',
          hint: 'Two sentences on the overview: what changed and why.'
        },
        review: {
          title: 'Code review',
          hint: 'Reads the diff and a few related parts of the code, and lists what looks wrong. Each finding is checked against the file, and nothing is posted unless you choose to.'
        },
        jobs: {
          title: 'Explain a failed job',
          hint: 'Reads the end of a failed job log and says what most likely broke.'
        },
        prDescription: {
          title: 'Pull request description',
          hint: 'Writes the title and description of a new pull request from the commits and the diff, filling in your template. You review it before anything is created.'
        },
        conflicts: {
          title: 'Suggest a conflict resolution',
          hint: 'Suggests how to merge one conflict. It sees only that conflict with a few lines around it, never a whole file. You read the suggestion and apply it with a click.'
        },
        judge: {
          title: 'Judge review comments',
          hint: 'Reads a comment next to the code it points at and says if it looks valid, already fixed or a nit. It can draft a reply. Nothing is posted unless you choose to.'
        },
        checks: {
          title: 'Explain a failed hook or push',
          hint: 'Reads the end of the output of a failed commit or push, with a few lines of code around each reported error, and suggests a fix. Paths and secrets are trimmed first.'
        }
      },
      rules: [
        {
          title: 'Flags stay rules',
          body: 'A model never decides what gets flagged. Flags come from your path and pattern rules.'
        },
        {
          title: 'It never posts',
          body: 'Everything it writes is a draft or a note on screen. Posting is always your click, as you.'
        },
        {
          title: 'It is labelled',
          body: 'Anything a model wrote carries a spark and the model name, and you can dismiss it.'
        },
        {
          title: 'What is sent',
          body: 'The merge request title, description, commit messages and diff, cut to a size limit. Never your host tokens.'
        }
      ]
    },
    flags: {
      import: 'Import .kensa.yml',
      export: 'Export',
      importMode: 'When importing',
      importAdd: 'Add to my rules',
      importReplace: 'Replace my rules',
      importFailed: 'Could not read that file',
      hits: (count: number) =>
        count === 0
          ? 'no matches in 30 days'
          : `${count} ${count === 1 ? 'request' : 'requests'} in 30 days`,
      columns: { rule: 'Rule', severity: 'Severity', hits: 'Hits' },
      hitsShort: (count: number) => `${count} in 30 d`,
      footnote:
        'Rules can live in your repo as .kensa.yml, so they are reviewed like code. Hits count the merge requests a rule matched in the last 30 days.',
      title: 'Flag rules',
      description:
        'A flag marks a review request that touches code needing extra care, and names the rule that matched. Rules run on the requests you are asked to review.',
      new: 'New rule',
      edit: 'Edit',
      delete: 'Delete rule',
      empty: 'No rules yet.',
      dialogTitle: 'Flag rule',
      dialogBody: 'Name it for what it protects, so the flag explains itself.',
      name: 'Name',
      kind: 'Matches',
      kinds: { paths: 'File paths', large: 'Large change' },
      severity: 'Severity',
      severities: { review: 'Review closely', block: 'Blocks merge', 'heads-up': 'Heads-up' },
      patterns: 'Patterns, one per line',
      patternsHint:
        '** crosses folders, * stays in one. A pattern with no slash matches in any folder.',
      threshold: 'Changed lines',
      thresholdHint: 'Tests, dependencies and generated files do not count.',
      largeHint: (lines: number) =>
        `over ${lines} changed lines outside tests, lockfiles and generated files`,
      save: 'Save rule'
    },
    categories: {
      behavior: 'What the review does with these files',
      behaviors: { show: 'Show as normal', collapse: 'Start folded', hide: 'Hide until asked' },
      title: 'File categories',
      description:
        'Groups files so large-change rules can skip tests, lockfiles and generated code. The changes list labels them.',
      names: {
        tests: { title: 'Tests', hint: 'Not counted as a large change' },
        dependencies: { title: 'Dependencies', hint: 'Lockfiles, not counted' },
        generated: { title: 'Generated', hint: 'Not counted' },
        binaries: { title: 'Binaries', hint: 'Counted by size only' }
      }
    },
    profile: {
      title: 'Profile',
      description: 'Who Kensa acts as on each connected host.',
      empty: 'Connect a GitLab to see your account here.',
      user: (username: string) => `@${username}`,
      you: 'You',
      youHint:
        'The name and picture Kensa shows for you. Leave the name empty to use your host account.',
      name: 'Display name',
      namePlaceholder: 'Your name',
      picture: 'Picture',
      pictureHint: 'Stays on this computer. It is cropped to a square and shrunk.',
      choosePicture: 'Choose a picture…',
      useHostPicture: 'Use my host picture',
      pictureFailed: 'Could not use that picture',
      pictureFailedBody: 'Try a PNG or JPEG file.',
      device: 'This device',
      deviceHint: (system: string, version: string) =>
        `${system} · Kensa ${version}. Settings, the local repo list and cached diffs live in the app data folder.`,
      openData: 'Open data folder',
      signOut: 'Sign out of every host',
      signOutHint: 'Removes your tokens from this computer. Your local repos and settings stay.',
      signOutButton: 'Sign out',
      confirmSignOut: 'Click again to sign out'
    },
    notifications: {
      title: 'Notifications',
      description:
        'Choose what pops up as a system notification and puts a red dot beside the page in the sidebar.',
      reviewRequests: 'Review requests',
      reviewRequestsHint: 'Someone asks you to review a merge request.',
      reReviews: 'Re-reviews',
      reReviewsHint: 'New commits land on a merge request you are reviewing.',
      replies: 'Replies',
      repliesHint: 'Someone replies in a thread you started or joined.',
      channels: { desktop: 'Pop-up', dot: 'Red dot', sound: 'Sound' },
      events: {
        review: { title: 'Review requests', hint: 'Someone asks you to review a merge request.' },
        rereview: {
          title: 'Re-reviews',
          hint: 'New commits land on a merge request you are reviewing.'
        },
        mention: { title: 'Mentions and replies', hint: 'Someone mentions you.' },
        comments: {
          title: 'New comments',
          hint: 'Someone comments on a request you wrote or are reviewing.'
        }
      },
      sound: {
        title: 'Sounds',
        description: 'Pick a voice for each event. Quiet hours and pause mute them all.',
        volume: 'Volume',
        volumeHint: 'How loud every sound plays.',
        muteFocused: 'Mute while Kensa is focused',
        muteFocusedHint: 'Stay silent when the window is in front, since you can see the change.',
        voiceFor: (event: string) => `Sound for ${event}`,
        pushHint: 'Whether a push plays a sound is set under Editor, Git checks.',
        events: {
          review: 'Review requests',
          rereview: 'Re-reviews',
          mention: 'Mentions',
          comments: 'New comments and replies',
          approved: 'Approval received',
          changes: 'Changes requested',
          pipelinePassed: 'Pipeline passed',
          pipelineFailed: 'Pipeline failed',
          merged: 'Merged',
          push: 'Push with checks',
          snooze: 'Snooze'
        },
        eventHints: {
          approved: 'Someone approves a request you wrote.',
          changes: 'A reviewer asks for changes on a request you wrote.',
          pipelinePassed: 'A pipeline you follow finishes green.',
          pipelineFailed: 'A pipeline you follow fails.',
          merged: 'A request you follow is merged.',
          snooze: 'You snooze a request.'
        } as Record<string, string>,
        voices: {
          soft: 'Soft chime',
          bell: 'Bell',
          pop: 'Pop',
          ping: 'Ping',
          double: 'Double tap',
          call: 'Call',
          rise: 'Rising notes',
          knock: 'Low knock',
          drop: 'Falling notes',
          fanfare: 'Fanfare',
          glide: 'Glide down',
          tick: 'Tick'
        }
      },
      playSound: 'Play',
      snoozeHour: 'Snooze until',
      snoozeHourHint: 'A snoozed merge request comes back at this time, today or tomorrow.',
      quiet: 'Quiet hours',
      quietHint: 'No pop-ups at these times. The red dots still show.',
      quietBetween: 'Quiet between',
      quietBetweenHint: 'The end can be earlier than the start, so 22:00 to 08:00 runs overnight.',
      quietTo: 'and'
    },
    keyboard: {
      title: 'Keyboard',
      preset: 'Key set',
      presetHint:
        'Start from a set of keys, then change single shortcuts below. Your own choices win.',
      presets: { default: 'Kensa', vim: 'Vim-like', gitlab: 'GitLab' },
      search: 'Find a shortcut',
      resetAll: 'Reset all',
      reset: 'Reset',
      change: 'Click, then press the new keys',
      pressKeys: 'Press the new keys. Escape cancels.',
      recording: 'Press keys…',
      taken: (name: string) => `Already used for: ${name}`,
      sharedWith: (names: string) => `Shares its key with: ${names}`,
      groups: {
        global: 'Everywhere',
        repo: 'Local repositories',
        review: 'Reviewing',
        issues: 'Issues'
      },
      noMatch: 'No shortcut matches.',
      printNote:
        'Kensa never opens the print dialog. Ctrl or Cmd with P is for Push, and the web view cannot print on it.',
      defaultsNote: (palette: string) =>
        `Click a shortcut to change it. The command menu is ${palette} by default.`,
      description: 'Every shortcut in Kensa. The command menu searches the same list.',
      toggleSidebar: 'Show or hide the sidebar',
      back: 'Go back',
      forward: 'Go forward',
      commandMenu: 'Open the command menu',
      devToolbar: 'Show or hide the dev toolbar (debug builds)',
      privacyToggle: 'Turn privacy mode on or off'
    },
    diff: {
      title: 'Diff and review',
      description: 'How changes look everywhere in Kensa.',
      layout: 'Layout',
      theme: 'Theme',
      themeHint: 'System follows your operating system.',
      preview: 'Preview',
      autoSplit: 'Side by side on wide windows',
      autoSplitHint:
        'Use the split layout when the window is at least 1280 px wide, whatever the default above says.',
      flaggedFirst: 'Flagged files first',
      flaggedFirstHint: 'List the files that tripped a flag rule above the rest.',
      collapseLong: 'Fold long files',
      collapseLongHint:
        'Files with more changed lines than this start folded. You can open them with a click.',
      never: 'Never',
      overLines: (count: number) => `Over ${count} lines`,
      ignoreSpace: 'Ignore whitespace changes',
      ignoreSpaceHint:
        'Lines that differ only in spaces or indentation show as unchanged. Press W in a review to switch.',
      viewedScroll: 'Mark files as viewed when I scroll past',
      viewedScrollHint:
        'A file is marked once it has scrolled out of view. Jumping with the file list marks nothing.',
      viewedPolicy: 'When a viewed file changes',
      viewedPolicyHint:
        'A push that touches a file you marked as viewed can unmark it, or leave the mark.',
      viewedUnmark: 'Unmark it',
      viewedKeep: 'Keep the mark',
      commentsGroup: 'Comments and activity',
      commentOrder: 'Order of comments',
      commentOrderHint: 'How the activity of a request is listed, on the overview.',
      replyOrder: 'Order of replies in a thread',
      replyOrderHint: 'The first comment of a thread always stays on top.',
      oldestFirst: 'Oldest first',
      latestFirst: 'Latest first',
      collapseResolved: 'Collapse resolved threads',
      collapseResolvedHint: 'A resolved thread shows as one line. Click it to open it.',
      systemEvents: 'Show system events',
      systemEventsHint: 'Pushes, label changes and the other lines the host writes by itself.',
      commentTimes: 'Comment times',
      commentTimesHint: 'How the time of a comment is written.',
      timesRelative: 'Relative, such as 2 h ago',
      timesAbsolute: 'Exact date and time',
      openSince: 'Open re-reviews on what changed',
      openSinceHint:
        'When you have reviewed a request before, start on the pushes since your last comment.',
      lineNumbers: 'Line numbers',
      lineNumbersHint: 'Show the old and new line number beside each line.',
      indicators: 'Change markers',
      indicatorsHint: 'How added and removed lines are marked.',
      indicatorOptions: { bars: 'Coloured bars', classic: 'Plus and minus', none: 'None' },
      highlight: 'Highlight inside a line',
      highlightHint: 'Mark the words or characters that changed within a changed line.',
      highlightOptions: {
        'word-alt': 'Words',
        word: 'Words and spaces',
        char: 'Characters',
        none: 'Off'
      },
      fontSize: 'Code size',
      fontSizeHint: 'In pixels. Lines are spaced to match.',
      tabSize: 'Tab width',
      tabSizeHint: 'Spaces a tab takes in the diff.',
      codeThemeDark: 'Code colours in dark mode',
      codeThemeHint: 'The colours used for code in diffs. Changes show on the next diff you open.',
      codeThemeLight: 'Code colours in light mode',
      themeBackground: 'Diff background',
      themeBackgroundHint: 'Match the app, or use the background the code theme was made with.',
      backgroundApp: 'Match the app',
      backgroundTheme: 'From the code theme',
      themes: { system: 'System', dark: 'Dark', light: 'Light' },
      wrap: 'Wrap long lines',
      wrapHint: 'Long lines break onto the next row instead of scrolling sideways.',
      layoutHint: 'Unified stacks old and new lines. Split puts them side by side.',
      unified: 'Unified',
      split: 'Split'
    },
    editor: {
      title: 'Editor and local repos',
      customHint: 'Any command line that takes a file and a line',
      detected: (version: string) => (version ? `Detected · ${version}` : 'Detected'),
      notInstalled: 'Not installed',
      columns: { project: 'Project', path: 'Local path', status: 'Status' },
      found: 'Found',
      notCloned: 'Not cloned',
      locate: 'Locate…',
      mismatch: "Remote doesn't match",
      fixRemote: 'Fix remote',
      unlink: 'Unlink',
      clone: 'Clone',
      checkout: 'Checking out',
      checkoutHint: 'What Kensa does when you check out a merge request from the command menu.',
      checkoutWith: 'Check out with',
      switchBranch: 'Switch branch',
      newWorktree: 'New worktree',
      worktreeHint: 'A worktree keeps your current branch as it is.',
      worktreeFolder: 'Worktree folder',
      worktreeFolderHint: 'Each branch gets its own folder inside this one.',
      worktreePlaceholder: 'C:/Users/you/code/.worktrees',
      git: 'Git',
      gitMissing: 'Git was not found on your PATH.',
      atLine: 'Open at the line',
      atLineHint: 'When you open a file from a comment or a diff, jump to its line.',
      cloneFolder: 'Clone into',
      cloneFolderHint: 'New clones go in a folder named after the project, inside this one.',
      cloneFolderPlaceholder: 'C:\\Users\\you\\code',
      browse: 'Browse…',
      missing: 'Folder not found',
      detached: 'detached',
      clean: 'clean',
      changes: (count: number) => `${count} ${count === 1 ? 'change' : 'changes'}`,
      description:
        'Open repos in your editor and clone new ones. Kensa never commits or pushes unless you ask.',
      openIn: 'Open files in',
      openInHint: 'Used by Open in editor on a repo or a file. The editor must be on your PATH.',
      custom: 'Custom command',
      command: 'Command',
      commandHint: 'Use {path} and {line}. Without {path}, the path is added at the end.',
      repos: 'Repositories on this computer',
      reposHint: 'Shows the commits you have not pushed for each repo.',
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
      cleared: 'Cleared',
      updatesGroup: 'Updates',
      storageGroup: 'Storage'
    },
    soonPage: {
      flagRules: 'Flag rules arrive in milestone 3.',
      fileCategories: 'File categories arrive in milestone 3.'
    },
    connections: {
      expires: (days: number) =>
        days < 0
          ? 'This token has expired'
          : days === 0
            ? 'This token expires today'
            : `This token expires in ${days} ${days === 1 ? 'day' : 'days'}`,
      title: 'Accounts & hosts',
      description:
        'The GitLab, GitHub and Azure DevOps accounts Kensa reads from. It only writes, such as a comment or an approval, when you click.',
      addGitlab: 'Add GitLab instance',
      addGithub: 'Add GitHub',
      addAzure: 'Add Azure DevOps',
      addConnection: 'Add a connection',
      addGithubDialog: {
        title: 'Connect GitHub',
        body: 'Kensa keeps the token in your system keychain and talks to github.com only.',
        token: 'Personal access token',
        tokenHint:
          'Create one under Settings, Developer settings. It needs read access to pull requests and repository contents.'
      },
      addAzureDialog: {
        title: 'Connect Azure DevOps',
        body: 'Kensa keeps the token in your system keychain and talks to dev.azure.com only.',
        organisation: 'Organisation',
        organisationHint:
          'The name in dev.azure.com/your-organisation. Pasting the address works too.',
        token: 'Personal access token',
        tokenHint:
          'Create one under User settings, Personal access tokens. It needs Code (read and write), Pull Request Threads (read and write) and Work Items (read and write).'
      },
      empty: 'No hosts connected. Add GitLab, GitHub or Azure DevOps to start.',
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
  diffFind: {
    label: 'Find in the diff',
    placeholder: 'Find in the diff',
    matchCase: 'Match case',
    wholeWord: 'Whole word',
    regex: 'Regular expression',
    previous: 'Previous match',
    next: 'Next match',
    close: 'Close',
    allFiles: 'All files',
    thisFile: 'This file',
    none: 'No results',
    invalid: 'Invalid pattern',
    position: (at: number, total: number, capped: boolean) =>
      `${at} of ${total}${capped ? '+' : ''}`,
    command: 'Find in the diff'
  },
  pageFind: {
    label: 'Find on the page',
    placeholder: 'Find on the page'
  },
  commandMenu: {
    placeholder: 'Search or jump to…',
    palette: {
      recents: 'Recents',
      people: 'People',
      help: 'Prefixes',
      requestsOf: (name: string) => `Requests by ${name}`,
      requestCount: (count: number) => `${count} ${count === 1 ? 'request' : 'requests'}`,
      noResults: (query: string) => `Nothing found for “${query}”`,
      noResultsTip: 'Try > for actions, # for numbers, @ for people or / for settings.',
      noPeople: 'No people yet. People come from the requests in your lists.',
      loading: 'Loading requests…',
      groups: 'Groups',
      reset: 'Reset learned ranking',
      resetDone: 'Learned ranking cleared',
      prefixes: [
        { key: '>', label: 'Run an action' },
        { key: '#', label: 'Find a request or issue by number' },
        { key: '!', label: 'Find a merge request by number' },
        { key: '@', label: 'Find a person' },
        { key: '/', label: 'Search settings' },
        { key: '?', label: 'Show this help' }
      ],
      previewRequest: (path: string, author: string, from: string, to: string) =>
        `${path} · ${author} · ${from} → ${to}`
    },
    settings: {
      group: 'Settings',
      pagesGroup: 'Settings pages',
      quickGroup: 'Quick settings',
      openPage: (page: string) => `Open settings: ${page}`,
      togglePrivate: 'Toggle private mode',
      switchTheme: 'Switch theme',
      aiOn: 'Turn AI on',
      aiOff: 'Turn AI off',
      changed: (title: string, value: string) => `${title}: ${value}`,
      choose: (title: string) => `Choose a value for ${title}`,
      back: 'Back to all results',
      openIt: 'Open',
      change: 'Change',
      moveHint: 'Enter changes a setting here',
      choiceHint: 'Enter picks an option',
      scopePlaceholder: 'Search settings…',
      scopeLabel: 'Settings',
      scopeFooter: 'Searching settings',
      scopeTip: 'Type s and a space, or a comma, to search only settings',
      recent: 'Recently changed',
      toggles: '↵ turns it on or off',
      chooses: '↵ shows the options',
      opens: '↵ opens the page',
      stepBack: 'Back',
      noResults: 'No setting matches. Try one word, such as "theme", "sound" or "key".',
      allSettings: 'All settings pages'
    },
    empty: 'Nothing matches.',
    goTo: 'Go to',
    mergeRequests: 'Merge requests',
    stashMessage: (branch: string) => `Kensa: before checking out ${branch}`,
    checkOut: (branch: string) => `Check out ${branch}`,
    checkOutHint: 'Fetches, then switches your clone to it',
    noClone: 'No local clone of this project is added yet.',
    checkedOut: (branch: string) => `Switched to ${branch}`,
    cherryPick: (sha: string) => `Cherry-pick ${sha} onto your current branch`,
    cherryPicked: (sha: string) => `Applied ${sha}`,
    cherryFailed: 'The cherry-pick did not apply, so nothing was changed.',
    openIn: 'Open in',
    shortcutsHint: 'Press ? for every shortcut',
    shortcutSheet: 'Keyboard shortcuts',
    shortcutNames: {
      commandMenu: 'Search and run commands',
      createPullRequest: 'Create a pull request for this repository',
      toggleSidebar: 'Show or hide the sidebar',
      filesPanel: 'Show or hide the file list',
      back: 'Go back',
      forward: 'Go forward',
      openWeb: 'Open this merge request on the web',
      checkOut: 'Check out this merge request',
      approve: 'Approve this merge request',
      refreshRequest: 'Refresh this merge request',
      requestReview: 'Request a review from someone',
      nextFile: 'Next file in the review',
      prevFile: 'Previous file in the review',
      toggleViewed: 'Mark the file in view as viewed',
      commentOnFile: 'Comment on the file in view',
      findInDiff: 'Find in the diff',
      toggleWhitespace: 'Ignore whitespace changes',
      cycleLineCount: 'Switch what the line count in the header shows',
      shortcutSheet: 'Show this list',
      commandPin: 'Command menu: pin the selected item to the top',
      commandBoost: 'Command menu: rank the selected item higher',
      commandLower: 'Command menu: rank the selected item lower',
      commandHide: 'Command menu: hide the selected item',
      devToolbar: 'Show or hide the dev toolbar',
      privacyToggle: 'Turn privacy mode on or off',
      issueNext: 'Issues: next issue',
      issuePrev: 'Issues: previous issue',
      issueSelect: 'Issues: select the issue',
      issueCreate: 'Issues: create an issue',
      issueStatus: 'Issues: set status',
      issueAssign: 'Issues: assign',
      issuePriority: 'Issues: set priority',
      issueLabels: 'Issues: set labels',
      issueEdit: 'Issues: rename the issue',
      issueSearch: 'Issues: search the list',
      issueFilter: 'Issues: open the filter menu',
      issueRefresh: 'Issues: refresh the list',
      issuePeek: 'Issues: peek at the issue',
      issueView: 'Issues: switch between list and board',
      issueLeft: 'Issues: board, go to the column on the left',
      issueRight: 'Issues: board, go to the column on the right',
      issueMoveLeft: 'Issues: board, move the card one column left',
      issueMoveRight: 'Issues: board, move the card one column right',
      push: 'Push the branch (in a local repository)',
      pull: 'Pull, or fetch when nothing is behind (in a local repository)',
      focusCommit: 'Go to the commit summary (in a local repository)',
      settingsSearch: 'Search settings',
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      zoomReset: 'Reset the zoom',
      issueDelete: 'Issues: delete the issue',
      personalAddTodo: 'Add a todo for this place',
      personalOpenTodos: 'Open your todos',
      tabNext: 'Tabs: next tab',
      tabPrev: 'Tabs: previous tab',
      tabClose: 'Tabs: close the tab',
      tabGo: 'Tabs: go to tab 1 to 9 (9 is the last)'
    },
    onThis: (iid: number) => `On !${iid}`,
    openPipeline: 'Open the pipeline',
    openWeb: (iid: number) => `Open !${iid} on the web`,
    move: 'Move',
    run: 'Run',
    close: 'Close',
    repositories: 'Local repositories',
    actions: 'Actions',
    toggleSidebar: 'Toggle sidebar',
    toggleDevToolbar: 'Show or hide dev toolbar',
    openPull: {
      action: 'Open a pull request by address or number…',
      title: 'Open a pull request',
      hint: 'Paste the web address of an Azure DevOps pull request, or type its number.',
      placeholder: 'https://dev.azure.com/org/project/_git/repo/pullrequest/42',
      open: 'Open',
      opening: 'Opening…',
      failed: 'Could not open that pull request'
    }
  },
  issues: {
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
    selected: (count: number) => `${count} selected`,
    clearSelection: 'Clear selection',
    bulk: { status: 'Status', assignee: 'Assignee', priority: 'Priority', labels: 'Labels' },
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
    list: 'Issues',
    row: {
      open: 'Open',
      status: 'Set status…',
      assignee: 'Assign…',
      priority: 'Set priority…',
      labels: 'Set labels…',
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
      addDescription: 'Add a description',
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
    },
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
      permissionHint:
        'Permanent delete needs a permission on the host that most people do not have.',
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
        ({ unknown: 'Status not loaded', open: 'Open', merged: 'Merged', closed: 'Closed' })[
          state
        ] ?? state,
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
      createHint:
        'Open the pull request dialog for a clone of this project, with this issue linked',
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
      group: 'Issues'
    },
    hints: { navigate: 'Move', open: 'Open', select: 'Select', back: 'Back' },
    fixtures: {
      label: 'Sample issues',
      hint: 'Show made-up issues instead of asking the host. Development builds only.'
    }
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
  }
} as const;
