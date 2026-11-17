const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;

export const isMac = /Mac/i.test(userAgent);
export const isWindows = /Windows/i.test(userAgent);

export const modKey = isMac ? '⌘' : 'Ctrl';

/** The label for a shortcut on this platform. */
export function shortcutLabel(shortcut: { mac: string; other: string }) {
  return isMac ? shortcut.mac : shortcut.other;
}
