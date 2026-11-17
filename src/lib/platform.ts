const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;

export const isMac = /Mac/i.test(userAgent);
export const isWindows = /Windows/i.test(userAgent);

export const modKey = isMac ? '⌘' : 'Ctrl';
