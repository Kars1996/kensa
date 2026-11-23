export const SHORTCUTS = {
  toggleSidebar: { keys: 'mod+\\', mac: '⌘\\', other: 'Ctrl \\' },
  back: { keys: 'mod+[', mac: '⌘[', other: 'Ctrl [' },
  forward: { keys: 'mod+]', mac: '⌘]', other: 'Ctrl ]' },
  devToolbar: { keys: 'mod+alt+d', mac: '⌘⌥D', other: 'Ctrl Alt D' },
  openWeb: { keys: 'mod+shift+o', mac: '⌘⇧O', other: 'Ctrl Shift O' },
  checkOut: { keys: 'shift+c', mac: '⇧C', other: 'Shift C' },
  filesPanel: { keys: 'mod+b', mac: '⌘B', other: 'Ctrl B' },
  approve: { keys: 'shift+a', mac: '⇧A', other: 'Shift A' },
  shortcutSheet: { keys: 'shift+slash', mac: '?', other: '?' },
  commandMenu: { keys: 'mod+k', mac: '⌘K', other: 'Ctrl K' }
} as const;
