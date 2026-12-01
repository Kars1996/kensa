export const SHORTCUTS = {
  toggleSidebar: { keys: 'mod+\\', mac: '⌘\\', other: 'Ctrl \\' },
  back: { keys: 'mod+[', mac: '⌘[', other: 'Ctrl [' },
  forward: { keys: 'mod+]', mac: '⌘]', other: 'Ctrl ]' },
  devToolbar: { keys: 'mod+alt+d', mac: '⌘⌥D', other: 'Ctrl Alt D' },
  privacyToggle: { keys: 'mod+shift+p', mac: '⌘⇧P', other: 'Ctrl Shift P' },
  openWeb: { keys: 'mod+shift+o', mac: '⌘⇧O', other: 'Ctrl Shift O' },
  checkOut: { keys: 'shift+c', mac: '⇧C', other: 'Shift C' },
  filesPanel: { keys: 'mod+b', mac: '⌘B', other: 'Ctrl B' },
  approve: { keys: 'shift+a', mac: '⇧A', other: 'Shift A' },
  nextFile: { keys: ']', mac: ']', other: ']' },
  prevFile: { keys: '[', mac: '[', other: '[' },
  toggleViewed: { keys: 'v', mac: 'V', other: 'V' },
  commentOnFile: { keys: 'm', mac: 'M', other: 'M' },
  toggleWhitespace: { keys: 'w', mac: 'W', other: 'W' },
  cycleLineCount: { keys: 'shift+d', mac: '⇧D', other: 'Shift D' },
  shortcutSheet: { keys: 'shift+slash', mac: '?', other: '?' },
  commandMenu: { keys: 'mod+k', mac: '⌘K', other: 'Ctrl K' },
  issueNext: { keys: 'j', mac: 'J', other: 'J' },
  issuePrev: { keys: 'k', mac: 'K', other: 'K' },
  issueSelect: { keys: 'x', mac: 'X', other: 'X' },
  issueCreate: { keys: 'c', mac: 'C', other: 'C' },
  issueStatus: { keys: 's', mac: 'S', other: 'S' },
  issueAssign: { keys: 'a', mac: 'A', other: 'A' },
  issuePriority: { keys: 'p', mac: 'P', other: 'P' },
  issueLabels: { keys: 'l', mac: 'L', other: 'L' },
  issueEdit: { keys: 'e', mac: 'E', other: 'E' },
  issueSearch: { keys: '/', mac: '/', other: '/' },
  issueFilter: { keys: 'f', mac: 'F', other: 'F' },
  issueRefresh: { keys: 'r', mac: 'R', other: 'R' },
  issuePeek: { keys: 'space', mac: 'Space', other: 'Space' },
  issueView: { keys: 'v', mac: 'V', other: 'V' },
  issueLeft: { keys: 'h', mac: 'H', other: 'H' },
  issueRight: { keys: 'shift+l', mac: '⇧L', other: 'Shift L' },
  issueMoveLeft: { keys: 'alt+left', mac: '⌥←', other: 'Alt Left' },
  issueMoveRight: { keys: 'alt+right', mac: '⌥→', other: 'Alt Right' }
} as const;

/** Sets of keys that replace the defaults. A user's own choices go on top of the chosen set. */
export const SHORTCUT_PRESETS: Record<'default' | 'vim' | 'gitlab', Record<string, string>> = {
  default: {},
  vim: { nextFile: 'j', prevFile: 'k', back: 'ctrl+o', filesPanel: 'mod+b' },
  gitlab: { nextFile: 'j', prevFile: 'k', filesPanel: 'f', toggleViewed: 'v' }
};
