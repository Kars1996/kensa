import { useEffect, useMemo } from 'react';

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';

import type { LogFilter } from '@/lib/bindings.gen';
import { layoutWindow, MAX_PAGES, PAGE_SIZE, type Checkpoints } from '@/lib/history-window';
import { logPagesQuery } from '@/lib/queries';

/**
 * The history as a window of pages. The lanes of each page continue from the page before, and the
 * first page of the window remembers its lanes, so scrolling back up draws the same graph.
 */
export function useHistoryPages(repoId: number, filter: LogFilter, flat: boolean) {
  const client = useQueryClient();
  const options = logPagesQuery(repoId, filter, PAGE_SIZE, MAX_PAGES);
  const query = useInfiniteQuery({ ...options, placeholderData: (previous) => previous });
  // One set of checkpoints per search, because lanes depend on which commits are shown.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new repo or filter is a new map on purpose
  const checkpoints = useMemo<Checkpoints>(() => new Map(), [repoId, filter]);
  const pages = query.data?.pages;
  const skips = query.data?.pageParams as number[] | undefined;
  const window = useMemo(
    () =>
      layoutWindow(
        checkpoints,
        skips ?? [],
        (pages ?? []).map((page) => page.commits),
        flat
      ),
    [checkpoints, skips, pages, flat]
  );
  // New commits moved the pages, so the lanes the window starts with are no longer known. Starting
  // again from the top is cheap and always right.
  const stale = window.stale && !query.isPlaceholderData;
  useEffect(() => {
    if (stale) void client.resetQueries({ queryKey: options.queryKey });
  }, [stale, client, options.queryKey]);

  return {
    commits: window.commits,
    rows: window.rows,
    /** The offset of the first loaded commit. It changes when pages are added above or dropped. */
    firstSkip: skips?.[0] ?? 0,
    total: pages?.[0]?.total ?? 0,
    fetchedAt: pages?.[0]?.fetchedAt ?? null,
    hasNextPage: query.hasNextPage,
    hasPreviousPage: query.hasPreviousPage,
    fetchNextPage: query.fetchNextPage,
    fetchPreviousPage: query.fetchPreviousPage,
    busy: query.isFetchingNextPage || query.isFetchingPreviousPage,
    /** Read the first page again and drop the rest. */
    restart: () => client.resetQueries({ queryKey: options.queryKey })
  };
}
