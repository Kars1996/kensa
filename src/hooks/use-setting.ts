import { useCallback } from 'react';

import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';

import { commands } from '@/lib/ipc';
import { settingsQuery } from '@/lib/queries';

import { SETTING_DEFAULTS, type SettingKey } from '@/constants/settings';

type SettingValue<K extends SettingKey> = (typeof SETTING_DEFAULTS)[K];

/** Read one saved setting and get a setter that saves it. The root route loads settings first. */
export function useSetting<K extends SettingKey>(key: K) {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(settingsQuery);
  const raw = data[key];
  const value = (raw === undefined ? SETTING_DEFAULTS[key] : JSON.parse(raw)) as SettingValue<K>;

  const { mutate } = useMutation({
    mutationFn: (next: SettingValue<K>) => commands.setSetting(key, JSON.stringify(next)),
    onMutate: (next) => {
      queryClient.setQueryData(settingsQuery.queryKey, (old) => ({
        ...old,
        [key]: JSON.stringify(next)
      }));
    }
  });
  const setValue = useCallback((next: SettingValue<K>) => mutate(next), [mutate]);

  return [value, setValue] as const;
}
