import type { QueryClient } from '@tanstack/react-query';

import { read, write } from '@/lib/notify';
import { noteRecentEntry } from '@/lib/settings-recent';
import type { SettingEntry } from '@/lib/settings-registry';
import { syncCloseToTray } from '@/lib/tray';

import { COPY } from '@/constants';
import { SETTING_DEFAULTS, type SettingKey } from '@/constants/settings';

/** Saved settings as the settings query holds them: each value is JSON text. */
export type SettingsData = Record<string, string> | undefined;

/** Settings that need more than a saved value, so the command menu sends the person to the page. */
const PAGE_ONLY = new Set<SettingKey>(['startMinimized']);

/** What else must happen when one of these settings changes. */
const SIDE_EFFECTS: Partial<Record<SettingKey, (value: unknown) => void>> = {
  closeToTray: (value) => syncCloseToTray(Boolean(value))
};

/** One saved setting read from the query data, or its default. */
function readKey(data: SettingsData, key: SettingKey): unknown {
  const raw = data?.[key];
  if (raw === undefined) return SETTING_DEFAULTS[key];
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return SETTING_DEFAULTS[key];
  }
}

/** The value an entry shows now. A setting that is not saved gives undefined. */
export function readEntry(data: SettingsData, entry: SettingEntry): unknown {
  const control = entry.control;
  if (!('key' in control) || control.key === undefined) return undefined;
  const value = readKey(data, control.key);
  if (control.kind === 'action') return value;
  if ('sub' in control && control.sub !== undefined) {
    const map = (value ?? {}) as Record<string, unknown>;
    return map[control.sub] ?? ('subDefault' in control ? control.subDefault : undefined);
  }
  return value;
}

/** Whether the command menu can change this setting by itself, without opening the page. */
export function canChangeInline(entry: SettingEntry): boolean {
  const control = entry.control;
  if (control.kind !== 'toggle' && control.kind !== 'choice') return false;
  return control.key !== undefined && !PAGE_ONLY.has(control.key);
}

/** Save a new value for an entry. A value inside a map keeps the rest of the map. */
export function writeEntry(client: QueryClient, entry: SettingEntry, value: unknown) {
  const control = entry.control;
  if (!('key' in control) || control.key === undefined) return;
  const key = control.key;
  const next =
    'sub' in control && control.sub !== undefined
      ? { ...(read(client, key) as Record<string, unknown>), [control.sub]: value }
      : value;
  // The key is only known at run time, and the registry check keeps its value type right.
  (write as (client: QueryClient, key: SettingKey, value: unknown) => void)(client, key, next);
  SIDE_EFFECTS[key]?.(next);
  noteRecentEntry(client, entry.id);
}

/** The words that show a value, such as "On" or the name of the chosen option. */
export function describeValue(entry: SettingEntry, value: unknown): string {
  const control = entry.control;
  if (control.kind === 'toggle') return value ? COPY.settings.search.on : COPY.settings.search.off;
  if (control.kind === 'choice') {
    return control.options.find((option) => option.value === value)?.label ?? String(value ?? '');
  }
  return typeof value === 'string' ? value : '';
}
