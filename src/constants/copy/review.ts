export const REVIEW_COPY = {
  review: {
    fileDraft: 'file',
    thread: 'Thread',
    resolvedThread: 'Resolved thread',
    lines: (last: number, first?: number | null) =>
      first ? `Lines ${first} to ${last}` : `Line ${last}`,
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
    deleteBody: 'It is removed for everyone on the request. This cannot be undone.',
    pending: 'Pending',
    moreContext: (lines: number) => `Show ${lines} lines either side`,
    lessContext: 'Show less',
    deleteDraft: 'Discard this comment',
    resolve: 'Resolve',
    unresolve: 'Reopen thread',
    changeStatus: 'Change the status of this thread',
    threadStatus: {
      active: 'Active',
      pending: 'Pending',
      fixed: 'Resolved',
      wontFix: "Won't fix",
      closed: 'Closed',
      byDesign: 'By design'
    },
    failed: 'The host could not finish that',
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
      approveHint: 'Counts towards the approvals this request needs.',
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
  fileComments: {
    action: 'Comment on file',
    shortcutHint: 'Comment on the whole file',
    placeholder: 'Comment on the whole file…',
    on: (path: string) => `on ${path}`,
    section: 'File comments',
    failed: 'Could not comment on the file'
  }
} as const;
