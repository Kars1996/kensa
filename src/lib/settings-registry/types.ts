import type { IconType } from 'react-icons';

import { SETTING_DEFAULTS, type SettingKey } from '@/constants/settings';

export type SettingValue<K extends SettingKey> = (typeof SETTING_DEFAULTS)[K];
export type BooleanKey = {
  [K in SettingKey]: SettingValue<K> extends boolean ? K : never;
}[SettingKey];

export type SettingsPageId =
  | 'profile'
  | 'notifications'
  | 'keyboard'
  | 'diff'
  | 'flags'
  | 'categories'
  | 'ai'
  | 'pullRequests'
  | 'issues'
  | 'editor'
  | 'connections'
  | 'general'
  | 'privacy'
  | 'appearance'
  | 'notes'
  | 'uploads'
  | 'languageServers';

export type SettingsPageInfo = {
  id: SettingsPageId;
  path: string;
  title: string;
  description: string;
  /** The heading it sits under in the settings navigation. */
  group: string;
  icon: IconType;
  keywords: string[];
};

type ChoiceOption = { value: string | number; label: string };

type SettingControl =
  /** `key` is absent when the switch is not a saved setting (start at login lives in the OS). */
  | { kind: 'toggle'; key?: SettingKey; sub?: string; subDefault?: boolean }
  | { kind: 'choice'; key: SettingKey; sub?: string; options: ChoiceOption[]; subDefault?: string }
  | { kind: 'text'; key: SettingKey }
  /** A button, a list or a picker on the page. `key` names the setting it edits, if any. */
  | { kind: 'action'; key?: SettingKey };

export type SettingEntry = {
  id: string;
  title: string;
  hint?: string;
  /** Other words people use for it. Matching is not case sensitive. */
  keywords: string[];
  page: SettingsPageId;
  /** The id of the row to scroll to. It is `id` when absent. */
  anchor?: string;
  control: SettingControl;
};
