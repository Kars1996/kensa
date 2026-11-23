import { useCallback } from 'react';

import { useQuery } from '@tanstack/react-query';

import { useSetting } from '@/hooks/use-setting';
import type { MergeRequestRow } from '@/lib/ipc';
import { inboxQuery, instancesQuery } from '@/lib/queries';

/**
 * Which account the lists are about. Zero shows every connected account together. An id narrows the
 * lists and the counts to that one, so a person with work and personal hosts can leave the other
 * alone. Both stay connected, and syncing and notifications keep covering all of them.
 */
export function useFocus() {
  const [stored, setFocus] = useSetting('focusInstance');
  const { data: instances = [] } = useQuery(instancesQuery);
  // A focus on an account that has been removed means everything again.
  const current = instances.find((instance) => instance.id === stored) ?? null;
  const matches = useCallback(
    (row: Pick<MergeRequestRow, 'instanceId'>) => current === null || row.instanceId === current.id,
    [current]
  );
  return { focus: current?.id ?? 0, current, instances, setFocus, matches };
}

/** The cached inbox, narrowed to the account in focus. */
export function useInboxRows() {
  const { matches } = useFocus();
  const select = useCallback((rows: MergeRequestRow[]) => rows.filter(matches), [matches]);
  return useQuery({ ...inboxQuery, select });
}
