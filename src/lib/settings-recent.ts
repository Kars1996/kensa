import type { QueryClient } from '@tanstack/react-query';

import { read, write } from '@/lib/notify';
import { SETTING_ENTRIES } from '@/lib/settings-registry';

import type { SettingKey } from '@/constants/settings';

const MAX_RECENT = 8;

/** The list with `id` first, once, and no longer than `max`. */
export function pushRecent(list: string[], id: string, max = MAX_RECENT): string[] {
  return [id, ...list.filter((item) => item !== id)].slice(0, max);
}

// The first plain entry of each saved key, so a change on a page can be named like a change in ⌘K.
const ENTRY_BY_KEY = new Map<string, string>();
for (const entry of SETTING_ENTRIES) {
  const control = entry.control;
  if (!('key' in control) || control.key === undefined) continue;
  if ('sub' in control && control.sub !== undefined) continue;
  if (!ENTRY_BY_KEY.has(control.key)) ENTRY_BY_KEY.set(control.key, entry.id);
}

/** The ids of the settings changed last, newest first, from the settings query data. */
export function recentIds(data: Record<string, string> | undefined): string[] {
  const raw = data?.settingsRecent;
  if (raw === undefined) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Remember that a setting changed. Keys that no setting entry owns are not listed. */
export function noteRecentSetting(client: QueryClient, key: SettingKey | string) {
  const id = ENTRY_BY_KEY.get(key);
  if (!id) return;
  noteRecentEntry(client, id);
}

/** Remember a setting by its entry id. */
export function noteRecentEntry(client: QueryClient, id: string) {
  const current = read(client, 'settingsRecent');
  if (current[0] === id) return;
  write(client, 'settingsRecent', pushRecent(current, id));
}
