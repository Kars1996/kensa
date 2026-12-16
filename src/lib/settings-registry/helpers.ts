import type { SettingKey } from '@/constants/settings';

import type { BooleanKey, SettingEntry, SettingValue } from './types';

export function toggle(key: BooleanKey, rest: Omit<SettingEntry, 'control'>): SettingEntry {
  return { ...rest, control: { kind: 'toggle', key } };
}

export function toggleIn(
  key: SettingKey,
  sub: string,
  subDefault: boolean,
  rest: Omit<SettingEntry, 'control'>
): SettingEntry {
  return { ...rest, control: { kind: 'toggle', key, sub, subDefault } };
}

export function choice<K extends SettingKey>(
  key: K,
  options: Array<{ value: SettingValue<K> & (string | number); label: string }>,
  rest: Omit<SettingEntry, 'control'>
): SettingEntry {
  return { ...rest, control: { kind: 'choice', key, options } };
}

export function text(key: SettingKey, rest: Omit<SettingEntry, 'control'>): SettingEntry {
  return { ...rest, control: { kind: 'text', key } };
}

export function action(rest: Omit<SettingEntry, 'control'>, key?: SettingKey): SettingEntry {
  return { ...rest, control: { kind: 'action', key } };
}
