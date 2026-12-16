import { useSetting } from '@/hooks/use-setting';

/** How comments and activity are listed and written, from the settings on the Diff and review page. */
export function useCommentDisplay() {
  const [order, setOrder] = useSetting('commentOrder');
  const [replyOrder] = useSetting('replyOrder');
  const [collapseResolved] = useSetting('collapseResolved');
  const [showSystemEvents] = useSetting('showSystemEvents');
  const [times] = useSetting('commentTimes');
  return {
    latestFirst: order === 'latest',
    toggleOrder: () => setOrder(order === 'latest' ? 'oldest' : 'latest'),
    repliesLatestFirst: replyOrder === 'latest',
    collapseResolved,
    showSystemEvents,
    times
  };
}
