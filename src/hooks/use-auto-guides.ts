import { useEffect, useRef } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { mrKeyOf } from '@/lib/keys';
import { aiReady } from '@/lib/ai';
import { loadGuide, makeGuide } from '@/lib/guide';
import { commands } from '@/lib/ipc';
import { read } from '@/lib/notify';
import { inboxQuery, mergeRequestQuery } from '@/lib/queries';

// A pass drafts a few, so turning this on for a long list does not start a flood of paid requests.
const PER_PASS = 3;
const PAUSE_MS = 1500;

/**
 * Draft the guide of a merge request as soon as it shows up, and edit it when it is pushed to, so it
 * is ready when the user opens it. It only runs when the user chose it in Settings, covers review
 * requests or every request, and tries each push once per session.
 */
export function useAutoGuides() {
  const queryClient = useQueryClient();
  const { data: rows = [] } = useQuery(inboxQuery);
  // The background check reads these from the cache, so they are loaded here.
  useQuery({ queryKey: ['ai-key-saved'], queryFn: () => commands.aiKeySaved(), staleTime: 60_000 });
  useQuery({ queryKey: ['ai-agents'], queryFn: () => commands.aiAgents(), staleTime: 600_000 });
  const tried = useRef(new Set<string>());
  const running = useRef(false);
  useEffect(() => {
    const mode = read(queryClient, 'aiAutoGuide');
    if (mode === 'off' || mode === 'open' || running.current || !aiReady(queryClient, 'guide'))
      return;
    const wanted = rows
      .filter((row) => (mode === 'all' ? true : row.reason === 'review'))
      .slice(0, 30);
    running.current = true;
    void (async () => {
      let done = 0;
      for (const row of wanted) {
        if (done >= PER_PASS) break;
        try {
          const mrKey = mrKeyOf(row);
          // A GitHub list row has no head commit, so the request is read once for it.
          const sha =
            row.headSha ||
            (
              await queryClient.fetchQuery(
                mergeRequestQuery(row.instanceId, row.projectId, row.iid)
              )
            ).headSha;
          if (!sha || tried.current.has(`${mrKey}:${sha}`)) continue;
          tried.current.add(`${mrKey}:${sha}`);
          if (loadGuide(queryClient, mrKey)?.sha === sha) continue;
          await makeGuide({
            queryClient,
            instanceId: row.instanceId,
            projectId: row.projectId,
            iid: row.iid,
            headSha: sha,
            reuse: true
          });
          done += 1;
          await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
        } catch {
          /* a failure is left for the guide page to show when the user opens it */
        }
      }
      running.current = false;
    })();
  }, [rows, queryClient]);
}
