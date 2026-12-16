import { SETTING_DEFAULTS } from '@/constants/settings';

import { ACCOUNT_ENTRIES } from './accounts';
import { AI_ENTRIES } from './ai';
import { DIFF_ENTRIES } from './diff';
import { EDITOR_ENTRIES } from './editor';
import { FLAG_ENTRIES } from './flags';
import { GENERAL_ENTRIES } from './general';
import { ISSUE_ENTRIES } from './issues';
import { KEYBOARD_ENTRIES } from './keyboard';
import { LANGUAGE_SERVER_ENTRIES } from './language-servers';
import { NOTIFICATION_ENTRIES } from './notifications';
import { PERSONAL_ENTRIES } from './personal';
import { PROFILE_ENTRIES } from './profile';
import { PULL_REQUEST_ENTRIES } from './pull-requests';
import { SHELL_ENTRIES } from './shell';
import { UPLOAD_ENTRIES } from './uploads';
import { SETTINGS_PAGE_BY_ID } from './pages';
import type { SettingEntry } from './types';

/**
 * The single list of every setting a person can change in Kensa. The settings search, the settings
 * landing page and the command menu all read it. A settings page marks a row with `settingId`
 * equal to the entry's `anchor` (or its `id`), so a search result can scroll to that row.
 */

export { SETTINGS_PAGE_BY_ID, SETTINGS_PAGES } from './pages';
export type { SettingEntry, SettingsPageId, SettingsPageInfo } from './types';

export const SETTING_ENTRIES: SettingEntry[] = [
  ...SHELL_ENTRIES,
  ...GENERAL_ENTRIES,
  ...PROFILE_ENTRIES,
  ...NOTIFICATION_ENTRIES,
  ...KEYBOARD_ENTRIES,
  ...DIFF_ENTRIES,
  ...FLAG_ENTRIES,
  ...AI_ENTRIES,
  ...PULL_REQUEST_ENTRIES,
  ...ISSUE_ENTRIES,
  ...EDITOR_ENTRIES,
  ...ACCOUNT_ENTRIES,
  ...PERSONAL_ENTRIES,
  ...UPLOAD_ENTRIES,
  ...LANGUAGE_SERVER_ENTRIES
];

/** The element id a page gives the row of this entry. */
export const anchorOf = (entry: SettingEntry) => entry.anchor ?? entry.id;

/** Catch a mistake in the registry while developing. It never runs in a build. */
function checkRegistry(entries: SettingEntry[] = SETTING_ENTRIES): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const defaults = SETTING_DEFAULTS as Record<string, unknown>;
  for (const entry of entries) {
    if (seen.has(entry.id)) problems.push(`Two entries use the id "${entry.id}".`);
    seen.add(entry.id);
    if (!SETTINGS_PAGE_BY_ID.has(entry.page)) problems.push(`${entry.id}: unknown page.`);
    const key = 'key' in entry.control ? entry.control.key : undefined;
    if (key !== undefined && !(key in defaults)) {
      problems.push(`${entry.id}: "${key}" is not in SETTING_DEFAULTS.`);
    }
    if (entry.control.kind === 'choice') {
      const base = defaults[entry.control.key];
      const expected = entry.control.sub ? undefined : typeof base;
      for (const option of entry.control.options) {
        if (expected && typeof option.value !== expected) {
          problems.push(`${entry.id}: option "${option.label}" has the wrong type.`);
        }
      }
    }
  }
  return problems;
}

if (import.meta.env.DEV) {
  for (const problem of checkRegistry()) console.error(`[settings registry] ${problem}`);
}
