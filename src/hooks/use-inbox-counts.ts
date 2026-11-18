import { useQuery } from '@tanstack/react-query';

import { useFlagged } from '@/hooks/use-flagged';
import { useSetting } from '@/hooks/use-setting';
import { rowKey } from '@/lib/notify';
import { inboxQuery } from '@/lib/queries';

/** The numbers beside the sidebar pages, from the cached inbox. */
export function useInboxCounts() {
  const { data: rows = [] } = useQuery(inboxQuery);
  const flagged = useFlagged();
  const [unread] = useSetting('unread');
  const waiting = new Set(unread);
  return {
    // A red dot shows beside a page while something on it has not been looked at.
    unreadReview: rows.some((row) => row.reason === 'review' && waiting.has(rowKey(row))),
    unreadMentions: rows.some((row) => row.mentioned && waiting.has(rowKey(row))),
    flagged: flagged.size,
    review: rows.filter((row) => row.reason === 'review').length,
    reviewing: rows.filter((row) => row.reviewing).length,
    mine: rows.filter((row) => row.reason === 'mine').length,
    mentions: rows.filter((row) => row.mentioned).length
  };
}
