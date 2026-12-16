import { mrKeyOf } from '@/lib/keys';
import { useFlagged } from '@/hooks/use-flagged';
import { useInboxRows } from '@/hooks/use-focus';
import { useSetting } from '@/hooks/use-setting';

/** The numbers beside the sidebar pages, from the cached inbox. */
export function useInboxCounts() {
  const { data: rows = [] } = useInboxRows();
  const flagged = useFlagged();
  const [unread] = useSetting('unread');
  const waiting = new Set(unread);
  return {
    // A red dot shows beside a page while something on it has not been looked at.
    unreadReview: rows.some((row) => row.reason === 'review' && waiting.has(mrKeyOf(row))),
    unreadMentions: rows.some((row) => row.mentioned && waiting.has(mrKeyOf(row))),
    flagged: flagged.size,
    review: rows.filter((row) => row.reason === 'review').length,
    reviewing: rows.filter((row) => row.reviewing).length,
    mine: rows.filter((row) => row.reason === 'mine').length,
    mentions: rows.filter((row) => row.mentioned).length
  };
}
