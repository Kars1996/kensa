import { useEffect } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import { mrKeyOf } from '@/lib/keys';
import { aiReady } from '@/lib/ai';
import { loadGuide, makeGuide } from '@/lib/guide';
import { read } from '@/lib/notify';

// Each push is tried once per session, so reopening a request never pays for the same draft twice.
const tried = new Set<string>();

/**
 * Draft or edit the guide in the background when a request is opened, if the user chose that in
 * Settings. The Guide tab finds it saved, and a failure is left for that tab to show.
 */
export function useGuideOnOpen(
  instanceId: number,
  projectId: number,
  iid: number,
  headSha: string
) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!headSha || read(queryClient, 'aiAutoGuide') !== 'open' || !aiReady(queryClient, 'guide')) {
      return;
    }
    const mrKey = mrKeyOf({ instanceId, projectId, iid });
    if (tried.has(`${mrKey}:${headSha}`) || loadGuide(queryClient, mrKey)?.sha === headSha) return;
    tried.add(`${mrKey}:${headSha}`);
    void makeGuide({ queryClient, instanceId, projectId, iid, headSha, reuse: true }).catch(
      () => {}
    );
  }, [queryClient, instanceId, projectId, iid, headSha]);
}
