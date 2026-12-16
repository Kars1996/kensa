import { useEffect } from 'react';

import { useNavigate, useRouterState } from '@tanstack/react-router';

import { useSetting } from '@/hooks/use-setting';

// A request is sent to its Conflicts tab once per session, so the user can still go back to the overview.
const opened = new Set<string>();

type Params = { instance: string; project: string; iid: string };

/** Open the Conflicts tab by itself for a request that cannot be merged, when the user asked for it. */
export function useAutoOpenConflicts(params: Params, hasConflicts: boolean) {
  const [auto] = useSetting('conflictAutoOpen');
  const navigate = useNavigate();
  const onOverview = useRouterState({
    select: (state) => /\/mr\/[^/]+\/[^/]+\/[^/]+\/?$/.test(state.location.pathname)
  });
  const key = `${params.instance}:${params.project}:${params.iid}`;
  useEffect(() => {
    if (!auto || !hasConflicts || !onOverview || opened.has(key)) return;
    opened.add(key);
    void navigate({ to: '/mr/$instance/$project/$iid/conflicts', params });
    // The params object is new on each render, and the key stands for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, hasConflicts, onOverview, key, navigate]);
}
