import { useEffect } from 'react';

import { useSetting } from '@/hooks/use-setting';

const DAY_MS = 24 * 60 * 60 * 1000;
export const HIT_WINDOW_DAYS = 30;

/**
 * Remember which merge requests each rule matched, with the time. The flags page counts them over
 * the last 30 days. A request is counted once per rule, however often it is opened.
 */
export function useRecordFlagHits(mrKey: string, ruleIds: string[] | null) {
  const [hits, setHits] = useSetting('flagHits');
  const signature = ruleIds?.join(',') ?? null;
  useEffect(() => {
    if (ruleIds === null || ruleIds.length === 0) return;
    const fresh = ruleIds.filter((id) => hits[id]?.[mrKey] === undefined);
    if (fresh.length === 0) return;
    const now = Date.now();
    const next: typeof hits = {};
    // Old entries are dropped here, so the setting stays small.
    for (const [id, requests] of Object.entries(hits)) {
      next[id] = Object.fromEntries(
        Object.entries(requests).filter(([, at]) => now - at < HIT_WINDOW_DAYS * DAY_MS)
      );
    }
    for (const id of fresh) next[id] = { ...next[id], [mrKey]: now };
    setHits(next);
    // The signature stands in for the list of ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mrKey, signature]);
}

/** How many merge requests a rule matched in the last 30 days. */
export function countHits(requests: Record<string, number> | undefined) {
  const now = Date.now();
  return Object.values(requests ?? {}).filter((at) => now - at < HIT_WINDOW_DAYS * DAY_MS).length;
}
