/** The page Kensa remembers for "where I left off". It sits in local storage, not in the settings. */
export const LAST_PAGE_KEY = 'kensa-last-page';

/** Pages that are not worth coming back to: settings, onboarding and the tray popover. */
const FORGOTTEN = /^\/(?:settings|onboarding|tray)(?:[/?#]|$)/;

/** Whether an address is a page to remember. */
export function isRememberable(href: string): boolean {
  return href.startsWith('/') && href !== '/' && !FORGOTTEN.test(href);
}

/** The address to open at start, from the Start page setting and the last page seen. */
export function startTarget(page: 'inbox' | 'issues' | 'last', last: string | null): string {
  if (page === 'issues') return '/issues';
  if (page === 'last' && last !== null && isRememberable(last)) return last;
  return '/inbox';
}
