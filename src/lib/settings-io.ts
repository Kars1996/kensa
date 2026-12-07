/**
 * Export and import of settings. This file has no imports, so a plain Node script can load it.
 * A settings file holds choices only. State that belongs to this machine or this session stays out,
 * and so do secrets: tokens live in the keychain, never in the settings table.
 */

/** Settings that are state, caches or device paths, not choices. They are not exported or imported. */
export const NOT_EXPORTED = new Set([
  'unread',
  'openTabs',
  'commandLearned',
  'commandRecents',
  'aiCache',
  'guideReviewed',
  'viewedFiles',
  'snoozed',
  'flagHits',
  'hiddenFiles',
  'settingsRecent',
  'onboardingCompletedAt',
  'skippedVersion',
  'projectRepoLinks',
  'pausedUntil',
  'focusInstance',
  'issuesFixtures',
  'issuesCreateLast',
  'issuesView',
  'issuesSavedViews',
  'issuesCollapsed',
  'issuesBoardHidden',
  'issuesTreeCollapsed',
  'issuesHiddenPanel',
  'prLastTarget',
  'profileAvatar',
  'gitRepoChoices',
  'sidebarWidth',
  'repoListWidth',
  'filesPanelWidth',
  'filesPanelOpen',
  'localReposOpen'
]);

export type SettingsFile = { app: 'kensa'; version: 1; settings: Record<string, unknown> };

/** The text of a settings file, from the saved values (each is JSON text). */
export function buildExport(saved: Record<string, string>, defaults: Record<string, unknown>) {
  const settings: Record<string, unknown> = {};
  for (const key of Object.keys(defaults).sort()) {
    if (NOT_EXPORTED.has(key)) continue;
    const raw = saved[key];
    if (raw === undefined) continue;
    try {
      settings[key] = JSON.parse(raw);
    } catch {
      /* A value that is not JSON is skipped. */
    }
  }
  const file: SettingsFile = { app: 'kensa', version: 1, settings };
  return { text: `${JSON.stringify(file, null, 2)}\n`, count: Object.keys(settings).length };
}

const kindOf = (value: unknown) =>
  Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;

/**
 * The settings in a file. Unknown keys, keys that are not exported and values of the wrong kind
 * are left out. `null` means the text is not a settings file.
 */
export function parseImport(
  text: string,
  defaults: Record<string, unknown>
): Record<string, unknown> | null {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof file !== 'object' || file === null) return null;
  const { app, settings } = file as Partial<SettingsFile>;
  if (app !== 'kensa' || typeof settings !== 'object' || settings === null) return null;
  const accepted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(settings)) {
    if (!(key in defaults) || NOT_EXPORTED.has(key)) continue;
    if (kindOf(value) !== kindOf(defaults[key])) continue;
    accepted[key] = value;
  }
  return accepted;
}

/** The keys that reset all settings must put back: every one that is a choice. */
export function resettableKeys(defaults: Record<string, unknown>): string[] {
  return Object.keys(defaults).filter((key) => !NOT_EXPORTED.has(key));
}
