import { useState } from 'react';

import { useSetting } from '@/hooks/use-setting';

import type { SettingKey } from '@/constants/settings';

// Set by the dev toolbar. While it is on, onboarding changes nothing: no host is connected, no
// repo is added, no setting is saved and onboarding is not marked as done.
let dryRun = false;
export const isDryRun = () => dryRun;
export const setDryRun = (value: boolean) => {
  dryRun = value;
};

/** A setting that saves, or in a dry run a copy that is thrown away when onboarding ends. */
export function useOnboardingSetting<K extends SettingKey>(key: K) {
  const [saved, setSaved] = useSetting(key);
  const [draft, setDraft] = useState(saved);
  return dryRun ? ([draft, setDraft] as const) : ([saved, setSaved] as const);
}
