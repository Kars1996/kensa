import { useCallback, useEffect, useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import { useSetting } from '@/hooks/use-setting';
import { chime } from '@/lib/notify';
import { nextMorning } from '@/lib/snooze';

type Keyed = { instanceId: number; projectId: number; iid: number };
const keyOf = (row: Keyed) => `${row.instanceId}:${row.projectId}:${row.iid}`;
const TICK_MS = 60 * 1000;

/** Hide a merge request until 09:00. It comes back by itself, or when the user brings it back. */
export function useSnooze() {
  const [snoozed, setSnoozed] = useSetting('snoozed');
  const [hour] = useSetting('snoozeHour');
  const queryClient = useQueryClient();
  // The clock moves once a minute, so a snooze that ends wakes the row without a reload.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  const isSnoozed = useCallback((row: Keyed) => (snoozed[keyOf(row)] ?? 0) > now, [snoozed, now]);
  const toggle = useCallback(
    (row: Keyed) => {
      const next = { ...snoozed };
      if ((next[keyOf(row)] ?? 0) > Date.now()) delete next[keyOf(row)];
      else {
        next[keyOf(row)] = nextMorning(hour);
        chime(queryClient, 'snooze');
      }
      // Drop the ones that ended, so the setting does not grow for ever.
      for (const [key, until] of Object.entries(next)) if (until <= Date.now()) delete next[key];
      setSnoozed(next);
    },
    [snoozed, setSnoozed, hour, queryClient]
  );
  /** Snooze or wake many at once, in one write. */
  const setMany = useCallback(
    (rows: Keyed[], on: boolean) => {
      const next = { ...snoozed };
      const until = nextMorning(hour);
      for (const row of rows) {
        if (on) next[keyOf(row)] = until;
        else delete next[keyOf(row)];
      }
      for (const [key, ends] of Object.entries(next)) if (ends <= Date.now()) delete next[key];
      setSnoozed(next);
      if (on && rows.length > 0) chime(queryClient, 'snooze');
    },
    [snoozed, setSnoozed, hour, queryClient]
  );
  const snoozedCount = Object.values(snoozed).filter((until) => until > now).length;
  return { isSnoozed, toggle, setMany, snoozedCount };
}
