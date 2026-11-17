import { useCallback } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';

import type { MergeRequestRow } from '@/lib/ipc';
import { instancesQuery } from '@/lib/queries';

/**
 * Open a merge request. GitLab ones open in Kensa. GitHub pull requests open on github.com
 * until their review pages are built.
 */
export function useOpenMergeRequest() {
  const navigate = useNavigate();
  const { data: instances = [] } = useQuery(instancesQuery);
  return useCallback(
    (row: MergeRequestRow) => {
      const kind = instances.find((instance) => instance.id === row.instanceId)?.kind;
      if (kind === 'github') {
        void openUrl(row.webUrl);
        return;
      }
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(row.instanceId),
          project: String(row.projectId),
          iid: String(row.iid)
        }
      });
    },
    [instances, navigate]
  );
}
