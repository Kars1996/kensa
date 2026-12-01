import { FaSyncAlt } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import { savedAgeOf } from '@/lib/issues-model';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

/**
 * Says which copy of the list is on screen. A list that is up to date says nothing. A saved list
 * says how old it is, and one that could not be refreshed says so, so nobody mistakes it for live.
 */
export function ListStatus({
  fetchedAt,
  refreshing,
  failed
}: {
  fetchedAt: number | null;
  refreshing: boolean;
  /** The host could not be reached the last time the list was refreshed. */
  failed: boolean;
}) {
  const copy = COPY.issues;
  const age = savedAgeOf(fetchedAt);
  if (!refreshing && !failed && age === null) return null;
  // A failed refresh on a copy that is not old yet still says so, with the age as it is.
  const text = refreshing ? copy.refreshing : copy.savedAt(age ?? copy.justNow);
  return (
    <p
      role='status'
      className={cn(
        'px-6 pb-2 text-xs',
        failed && !refreshing ? 'text-warning' : 'text-foreground-subtle'
      )}
    >
      {text}
    </p>
  );
}

/** The refresh button of the header. It turns while the host is being read. */
export function RefreshButton({
  refreshing,
  shortcut,
  onRefresh
}: {
  refreshing: boolean;
  shortcut: string;
  onRefresh: () => void;
}) {
  return (
    <button
      type='button'
      onClick={onRefresh}
      disabled={refreshing}
      aria-label={COPY.issues.refresh}
      data-tip={`${COPY.issues.refresh} (${shortcut})`}
      className='grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors outline-none hover:bg-white/6 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-60 motion-reduce:transition-none'
    >
      <FaSyncAlt
        size={12}
        className={cn(refreshing && 'animate-spin motion-reduce:animate-none')}
      />
    </button>
  );
}

/** "200 of 1,340 · Load more" under the list. Loading more is a click, so nothing arrives unasked. */
export function LoadMore({
  loaded,
  total,
  loading,
  onLoad
}: {
  loaded: number;
  total: number;
  loading: boolean;
  onLoad: () => void;
}) {
  return (
    <div className='flex items-center justify-center gap-3 py-4 text-[13px] text-foreground-subtle'>
      <span className='tabular-nums'>{COPY.issues.loaded(loaded, total)}</span>
      <span aria-hidden>·</span>
      <Button variant='secondary' size='sm' disabled={loading} onClick={onLoad}>
        {loading ? COPY.issues.loadingMore : COPY.issues.loadMore}
      </Button>
    </div>
  );
}
