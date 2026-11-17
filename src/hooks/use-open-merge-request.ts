import { useCallback } from 'react';

import { useNavigate } from '@tanstack/react-router';

import type { MergeRequestRow } from '@/lib/ipc';

/** Open a merge request or pull request in Kensa. */
export function useOpenMergeRequest() {
  const navigate = useNavigate();
  return useCallback(
    (row: MergeRequestRow) =>
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(row.instanceId),
          project: String(row.projectId),
          iid: String(row.iid)
        }
      }),
    [navigate]
  );
}
