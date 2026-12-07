import type { QueryClient } from '@tanstack/react-query';

const EVENT = 'kensa:refresh-request';

/**
 * Refresh the request on screen. The command menu calls it. The refresh button in the request
 * header listens, because it owns the spinner and the "Updated" time.
 */
export function requestRefresh() {
  window.dispatchEvent(new Event(EVENT));
}

/** Listen for `requestRefresh`. Returns the function that stops listening. */
export function onRefreshRequest(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

/**
 * Fetch the request again: its details, discussions, drafts, commits, versions and pipeline. Only
 * queries that are on screen are fetched, and the data on screen stays until new data arrives, so
 * the diff, the scroll position and the selection are not touched. A patch is cached by its head
 * commit, so one for the same commit is left alone, and one for a new head loads by itself when the
 * details show the new commit. Rejects when a fetch fails.
 */
export function refreshRequestQueries(
  queryClient: QueryClient,
  instanceId: number,
  projectId: number,
  iid: number
) {
  return queryClient.refetchQueries(
    {
      queryKey: ['merge-request', instanceId, projectId, iid],
      type: 'active',
      predicate: (query) => query.queryKey[4] !== 'patch'
    },
    { throwOnError: true }
  );
}
