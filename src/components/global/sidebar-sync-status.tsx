import { useQuery } from '@tanstack/react-query';

import { EMPTY_SYNC, INBOX_SYNC_KEY, type InboxSyncState } from '@/hooks/use-inbox-sync';
import { formatAge } from '@/lib/format';
import { instancesQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

/** The state of the connection and the last refresh of the inbox. */
export function SyncStatus() {
  const { data: instances = [] } = useQuery(instancesQuery);
  const { data: sync = EMPTY_SYNC } = useQuery<InboxSyncState>({
    queryKey: INBOX_SYNC_KEY,
    queryFn: () => EMPTY_SYNC,
    staleTime: Infinity
  });
  const failed = sync.errors.length > 0;
  const label =
    instances.length === 0
      ? COPY.sidebar.notSynced
      : failed
        ? COPY.sync.failed
        : sync.running || sync.at === null
          ? COPY.inbox.refreshing
          : COPY.sync.ago(formatAge(sync.at / 1000));
  return (
    <div
      data-tip={sync.errors.join(' · ')}
      className='flex h-8 items-center gap-2 rounded-lg bg-well px-2.5 text-xs text-foreground-muted ring-1 ring-line-subtle'
    >
      <span
        className={cn(
          'size-1.5 rounded-full',
          instances.length === 0 ? 'bg-foreground-subtle' : failed ? 'bg-negative' : 'bg-positive'
        )}
      />
      {label}
    </div>
  );
}
