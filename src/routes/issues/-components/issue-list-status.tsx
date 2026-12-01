import { FaSyncAlt } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import { savedAgeOf } from '@/lib/issues-model';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

/**
 * A fixed-width slot next to the refresh button. It always takes the same room, so the text that
 * changes inside it (a time, "Refreshing…") never moves anything around it. Long text is cut with
 * an ellipsis and read in full from the tooltip.
 */
export function SyncSlot({
  text,
  tip,
  warn = false,
  className
}: {
  text: string;
  /** The whole sentence, for when the slot is too narrow for it. */
  tip?: string;
  warn?: boolean;
  className?: string;
}) {
  return (
    <span
      role='status'
      data-tip={tip ?? (text || undefined)}
      className={cn(
        'block w-44 min-w-0 shrink truncate text-right text-xs tabular-nums',
        warn ? 'text-warning' : 'text-foreground-subtle',
        className
      )}
    >
      {text}
    </span>
  );
}

/**
 * Says which copy of the list is on screen. A list that is up to date says so, a saved list says how
 * old it is, and one that could not be refreshed says that, so nobody mistakes it for live.
 */
export function ListSync({
  fetchedAt,
  refreshing,
  failed,
  partial
}: {
  fetchedAt: number | null;
  refreshing: boolean;
  /** The host could not be reached the last time the list was refreshed. */
  failed: boolean;
  /** A host did not answer, so the list shows its saved copy. Its name is for the tooltip. */
  partial: string | null;
}) {
  const copy = COPY.issues.sync;
  const age = savedAgeOf(fetchedAt);
  if (refreshing) return <SyncSlot text={copy.refreshing} />;
  if (partial)
    return <SyncSlot warn text={copy.partial} tip={COPY.issues.states.cachedFailed(partial)} />;
  if (failed) {
    return <SyncSlot warn text={copy.failed(age ?? COPY.issues.justNow)} tip={copy.failedTip} />;
  }
  if (age !== null) return <SyncSlot text={copy.saved(age)} tip={COPY.issues.savedAt(age)} />;
  return <SyncSlot text={copy.fresh} />;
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
