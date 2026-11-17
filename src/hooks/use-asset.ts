import { useQuery } from '@tanstack/react-query';

import { commands } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';

/**
 * An image behind GitLab's login, as a data URL. The core fetches it with the token and keeps it,
 * so a repeat view costs nothing. Returns `undefined` while it loads and `null` if it cannot be shown.
 */
export function useAsset(
  instanceId: number | undefined,
  url: string | null | undefined,
  projectId?: number
) {
  const { data } = useQuery({
    queryKey: queryKeys.asset(instanceId ?? 0, projectId ?? 0, url ?? ''),
    queryFn: () => commands.getAsset(instanceId ?? 0, projectId ?? null, url ?? ''),
    enabled: instanceId !== undefined && Boolean(url),
    staleTime: Infinity,
    gcTime: Infinity
  });
  // `undefined` while it loads, `null` when GitLab would not give the picture.
  return data;
}
