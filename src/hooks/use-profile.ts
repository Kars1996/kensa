import { useQuery } from '@tanstack/react-query';

import { useSetting } from '@/hooks/use-setting';
import { instancesQuery } from '@/lib/queries';

/** The name and picture Kensa shows for the user. Their own choices win over what a host says. */
export function useProfile() {
  const { data: instances = [] } = useQuery(instancesQuery);
  const [customName, setCustomName] = useSetting('profileName');
  const [customAvatar, setCustomAvatar] = useSetting('profileAvatar');
  const host = instances[0];
  return {
    name: customName.trim() || host?.name || host?.username || '',
    avatar: customAvatar || host?.avatarUrl || null,
    instanceId: customAvatar ? undefined : host?.id,
    customName,
    customAvatar,
    setCustomName,
    setCustomAvatar,
    hasHost: host !== undefined
  };
}
