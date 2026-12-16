import { useQuery, useQueryClient } from '@tanstack/react-query';

import { SyncStatus } from '@/components/global/sync-status';
import {
  EMPTY_SYNC,
  INBOX_SYNC_KEY,
  refreshInbox,
  type InboxSyncState
} from '@/hooks/use-inbox-sync';
import { instancesQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

export function useSyncState() {
  const { data } = useQuery<InboxSyncState>({
    queryKey: INBOX_SYNC_KEY,
    queryFn: () => EMPTY_SYNC,
    staleTime: Infinity
  });
  return data ?? EMPTY_SYNC;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className='flex items-center gap-3 py-1 font-mono text-[11.5px]'>
      <span className='w-32 shrink-0 text-foreground-subtle'>{label}</span>
      <span className={cn('min-w-0 flex-1 truncate', tone)}>{value}</span>
    </div>
  );
}

export function SyncPanel() {
  const queryClient = useQueryClient();
  const sync = useSyncState();
  const { data: instances = [] } = useQuery(instancesQuery);
  return (
    <div className='min-h-0 flex-1 overflow-y-auto p-3'>
      <div className='mb-2 flex items-center justify-end'>
        <SyncStatus
          at={sync.at}
          running={sync.running}
          errors={sync.errors}
          onRefresh={() => void refreshInbox(queryClient, true)}
        />
      </div>
      {instances.map((instance) => (
        <Stat
          key={instance.id}
          label={instance.baseUrl.replace(/^https?:\/\//, '')}
          value={`${instance.username} · every ${instance.pollFocusedSecs} s open, ${instance.pollBackgroundSecs} s hidden`}
        />
      ))}
      {sync.errors.map((message) => (
        <p
          key={message}
          className='mt-2 rounded-md bg-negative/10 px-2.5 py-1.5 text-xs text-negative'
        >
          {message}
        </p>
      ))}
    </div>
  );
}
