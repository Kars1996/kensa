/**
 * Pure rules of the tab strip. This file has no imports, so a plain Node script can load it.
 * A tab is one open request, issue or local repository. Pinned tabs always sit first.
 */

export type TabKind = 'request' | 'issue' | 'repo' | 'page';

/** The sidebar pages that can be a tab. The key of such a tab is `page:<id>`. */
export const PAGE_TAB_IDS = [
  'inbox',
  'reviewing',
  'mine',
  'mentions',
  'flagged',
  'issues',
  'todos'
] as const;

export type Tab = {
  /** What the tab shows, such as `request:1:7:42`. One tab per key. */
  key: string;
  kind: TabKind;
  /** The address the tab goes to, with the sub page it was left on. */
  path: string;
  /** The last known title, shown until fresh data arrives. */
  title: string;
  pinned: boolean;
};

export const MAX_TABS = 40;

export type TabTarget = { key: string; kind: TabKind; base: string };

/** The tab an address belongs to, or `null` for a page that is not a request, issue or repository. */
export function parseTabPath(pathname: string): TabTarget | null {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'mr' && parts.length >= 4) {
    const [, instance, project, iid] = parts;
    return {
      key: `request:${instance}:${project}:${iid}`,
      kind: 'request',
      base: `/mr/${instance}/${project}/${iid}`
    };
  }
  if (parts[0] === 'issues' && parts.length >= 3) {
    const [, instance, id] = parts;
    return { key: `issue:${instance}:${id}`, kind: 'issue', base: `/issues/${instance}/${id}` };
  }
  if (parts[0] === 'local' && parts.length >= 2) {
    return { key: `repo:${parts[1]}`, kind: 'repo', base: `/local/${parts[1]}` };
  }
  if ((PAGE_TAB_IDS as readonly string[]).includes(parts[0] ?? '')) {
    return { key: `page:${parts[0]}`, kind: 'page', base: `/${parts[0]}` };
  }
  return null;
}

/** Keep the pinned tabs first. The order inside each group stays as it was. */
function pinnedFirst(tabs: Tab[]): Tab[] {
  return [...tabs.filter((tab) => tab.pinned), ...tabs.filter((tab) => !tab.pinned)];
}

/** Drop the oldest tabs that are not pinned and not `keep`, once there are too many. */
function capped(tabs: Tab[], keep: string): Tab[] {
  let extra = tabs.length - MAX_TABS;
  if (extra <= 0) return tabs;
  return tabs.filter((tab) => {
    if (extra > 0 && !tab.pinned && tab.key !== keep) {
      extra -= 1;
      return false;
    }
    return true;
  });
}

type Entry = { key: string; kind: TabKind; path: string; title?: string };

/**
 * Show an entry as a tab. A tab that exists takes the new address and title. A new tab opens
 * right after `after`, like a browser, or at the end of the strip.
 */
export function openTab(tabs: Tab[], entry: Entry, after?: string): Tab[] {
  const index = tabs.findIndex((tab) => tab.key === entry.key);
  if (index >= 0) {
    const old = tabs[index];
    const title = entry.title?.trim() ? entry.title : old.title;
    if (old.path === entry.path && old.title === title) return tabs;
    return tabs.map((tab, at) => (at === index ? { ...tab, path: entry.path, title } : tab));
  }
  const tab: Tab = {
    key: entry.key,
    kind: entry.kind,
    path: entry.path,
    title: entry.title?.trim() ? entry.title : '',
    pinned: false
  };
  const anchor = after === undefined ? -1 : tabs.findIndex((item) => item.key === after);
  const firstLoose = tabs.findIndex((item) => !item.pinned);
  const at = anchor >= 0 ? anchor + 1 : tabs.length;
  const next = [...tabs];
  // A new tab never lands inside the pinned group.
  next.splice(firstLoose < 0 ? tabs.length : Math.max(at, firstLoose), 0, tab);
  return capped(next, entry.key);
}

/** Close a tab. `next` is the tab to show when the closed one was in view, or `null` for none left. */
export function closeTab(tabs: Tab[], key: string): { tabs: Tab[]; next: Tab | null } {
  const index = tabs.findIndex((tab) => tab.key === key);
  if (index < 0) return { tabs, next: null };
  const rest = tabs.filter((tab) => tab.key !== key);
  return { tabs: rest, next: rest[Math.min(index, rest.length - 1)] ?? null };
}

/** Close every tab but this one. Pinned tabs stay. */
export function closeOthers(tabs: Tab[], key: string): Tab[] {
  return tabs.filter((tab) => tab.key === key || tab.pinned);
}

/** Close the tabs after this one. Pinned tabs stay. */
export function closeToRight(tabs: Tab[], key: string): Tab[] {
  const index = tabs.findIndex((tab) => tab.key === key);
  if (index < 0) return tabs;
  return tabs.filter((tab, at) => at <= index || tab.pinned);
}

/** Pin or unpin a tab. A pinned tab joins the end of the pinned group. */
export function togglePin(tabs: Tab[], key: string): Tab[] {
  const tab = tabs.find((item) => item.key === key);
  if (!tab) return tabs;
  const flipped = { ...tab, pinned: !tab.pinned };
  const others = tabs.filter((item) => item.key !== key);
  const pinned = others.filter((item) => item.pinned);
  const loose = others.filter((item) => !item.pinned);
  // A pinned tab ends the pinned group. An unpinned tab leads the loose group.
  return [...pinned, flipped, ...loose];
}

/** Move a tab to the place of another. A tab cannot cross from its group into the other. */
export function moveTab(tabs: Tab[], from: string, to: string): Tab[] {
  const source = tabs.findIndex((tab) => tab.key === from);
  const target = tabs.findIndex((tab) => tab.key === to);
  if (source < 0 || target < 0 || source === target) return tabs;
  if (tabs[source].pinned !== tabs[target].pinned) return tabs;
  const next = [...tabs];
  const [moved] = next.splice(source, 1);
  next.splice(target, 0, moved);
  return pinnedFirst(next);
}

/** The tab `delta` steps from the one in view. It wraps round at both ends. */
export function stepTab(tabs: Tab[], activeKey: string | null, delta: number): Tab | null {
  if (tabs.length === 0) return null;
  const index = tabs.findIndex((tab) => tab.key === activeKey);
  if (index < 0) return delta >= 0 ? tabs[0] : tabs[tabs.length - 1];
  return tabs[(index + delta + tabs.length) % tabs.length];
}

/** The tab for Ctrl 1 to 9. Number 9 is always the last tab, like a browser. */
export function nthTab(tabs: Tab[], number: number): Tab | null {
  if (tabs.length === 0 || number < 1) return null;
  return number >= 9 ? tabs[tabs.length - 1] : (tabs[number - 1] ?? null);
}

const KINDS: TabKind[] = ['request', 'issue', 'repo', 'page'];

/** Read tabs from saved data. Anything that does not fit is dropped, and each key stays once. */
export function normaliseTabs(raw: unknown): Tab[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const tabs: Tab[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const { key, kind, path, title, pinned } = item as Record<string, unknown>;
    if (typeof key !== 'string' || typeof path !== 'string' || seen.has(key)) continue;
    if (!KINDS.includes(kind as TabKind) || !path.startsWith('/')) continue;
    seen.add(key);
    tabs.push({
      key,
      kind: kind as TabKind,
      path,
      title: typeof title === 'string' ? title : '',
      pinned: pinned === true
    });
  }
  return pinnedFirst(tabs).slice(0, MAX_TABS);
}
