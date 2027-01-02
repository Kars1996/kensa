import { useQuery } from '@tanstack/react-query';
import { convertFileSrc } from '@tauri-apps/api/core';

import { commands } from '@/lib/ipc';

/** `true` for a file name that is a video, going by its extension. */
export function isVideo(url: string) {
  return /\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(url);
}

/**
 * A video behind the host's login, as an address the player can stream. The core saves it to the
 * cache folder once. `undefined` while it loads, `null` when it cannot be had.
 */
export function useMediaSrc(
  instanceId: number | undefined,
  url: string | null | undefined,
  projectId?: number
) {
  const { data, isError } = useQuery({
    queryKey: ['media', instanceId ?? 0, projectId ?? 0, url ?? ''],
    queryFn: async () => {
      const path = await commands.getMedia(instanceId ?? 0, projectId ?? null, url ?? '');
      return path ? convertFileSrc(path) : null;
    },
    enabled: instanceId !== undefined && Boolean(url),
    staleTime: Infinity,
    gcTime: Infinity
  });
  return isError ? null : data;
}
