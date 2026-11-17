import { useQuery } from '@tanstack/react-query';

import { useFlagged } from '@/hooks/use-flagged';
import { inboxQuery } from '@/lib/queries';

/** The numbers beside the sidebar pages, from the cached inbox. */
export function useInboxCounts() {
  const { data: rows = [] } = useQuery(inboxQuery);
  const flagged = useFlagged();
  return {
    flagged: flagged.size,
    review: rows.filter((row) => row.reason === 'review').length,
    reviewing: rows.filter((row) => row.reviewing).length,
    mine: rows.filter((row) => row.reason === 'mine').length,
    mentions: rows.filter((row) => row.mentioned).length
  };
}
