import { useCallback } from 'react';

import { useSetting } from '@/hooks/use-setting';

/** The properties an issue can show on a row or a board card. */
export const DISPLAY_KEYS = [
  'id',
  'priority',
  'status',
  'labels',
  'parent',
  'iteration',
  'estimate',
  'assignee',
  'comments',
  'pullRequests'
] as const;
export type DisplayKey = (typeof DISPLAY_KEYS)[number];

/** Everything shows, except the parent: it is a lot of text on a card, so it waits to be asked for. */
export const DISPLAY_DEFAULTS: Record<DisplayKey, boolean> = {
  id: true,
  priority: true,
  status: true,
  labels: true,
  parent: false,
  iteration: true,
  estimate: true,
  assignee: true,
  comments: true,
  pullRequests: true
};

/** Which issue properties show. The choice is saved, and it applies to the list, the tree and the board. */
export function useIssueDisplay() {
  const [stored, setStored] = useSetting('issuesDisplay');
  const shows = useCallback((key: DisplayKey) => stored[key] ?? DISPLAY_DEFAULTS[key], [stored]);
  const set = useCallback(
    (key: DisplayKey, value: boolean) => setStored({ ...stored, [key]: value }),
    [stored, setStored]
  );
  const reset = useCallback(() => setStored({}), [setStored]);
  return { shows, set, reset };
}
