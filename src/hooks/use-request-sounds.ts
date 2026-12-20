import { useEffect } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import type { MergeRequestDetail } from '@/lib/ipc';
import { mrKeyOf } from '@/lib/keys';
import { chime } from '@/lib/notify';
import { instancesQuery } from '@/lib/queries';
import { requestSound } from '@/lib/request-sounds';

/**
 * Play a sound when a request the user follows is approved, gets a change request, passes or
 * fails its pipeline, or is merged. It watches the request pages the app already loads, so it
 * adds no request of its own.
 */
export function useRequestSounds() {
  const queryClient = useQueryClient();
  useEffect(() => {
    // The last detail seen per request. A first load only fills this and makes no sound.
    const seen = new Map<string, MergeRequestDetail>();
    return queryClient.getQueryCache().subscribe((event) => {
      const { query } = event;
      const [head, instanceId, projectId, iid, extra] = query.queryKey;
      if (event.type !== 'updated' || event.action.type !== 'success') return;
      if (head !== 'merge-request' || extra !== undefined) return;
      const after = query.state.data as MergeRequestDetail | undefined;
      if (!after?.row) return;
      const key = mrKeyOf({ instanceId, projectId, iid });
      const before = seen.get(key);
      seen.set(key, after);
      if (!before) return;
      const me = queryClient
        .getQueryData<Array<{ id: number; username: string }>>(instancesQuery.queryKey)
        ?.find((instance) => instance.id === after.row.instanceId)?.username;
      const sound = requestSound(before, after, me);
      if (sound) chime(queryClient, sound);
    });
  }, [queryClient]);
}
