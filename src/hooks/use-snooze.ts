import { useCallback, useState } from 'react';

import { useSetting } from '@/hooks/use-setting';

const DAY_MS = 24 * 60 * 60 * 1000;

type Keyed = { instanceId: number; projectId: number; iid: number };
const keyOf = (row: Keyed) => `${row.instanceId}:${row.projectId}:${row.iid}`;

/** Hide a merge request for a day. It comes back by itself, or when the user brings it back. */
export function useSnooze() {
  const [snoozed, setSnoozed] = useSetting('snoozed');
  // Read the clock once, so rendering stays the same from one pass to the next.
  const [now] = useState(() => Date.now());
  const isSnoozed = useCallback((row: Keyed) => (snoozed[keyOf(row)] ?? 0) > now, [snoozed, now]);
  const toggle = useCallback(
    (row: Keyed) => {
      const next = { ...snoozed };
      if ((next[keyOf(row)] ?? 0) > Date.now()) delete next[keyOf(row)];
      else next[keyOf(row)] = Date.now() + DAY_MS;
      // Drop the ones that ended, so the setting does not grow for ever.
      for (const [key, until] of Object.entries(next)) if (until <= Date.now()) delete next[key];
      setSnoozed(next);
    },
    [snoozed, setSnoozed]
  );
  return { isSnoozed, toggle };
}
