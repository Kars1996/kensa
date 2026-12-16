import { useCallback, useEffect, useRef, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useHotkeys } from 'react-hotkeys-hook';
import { FaExclamationTriangle, FaSyncAlt } from 'react-icons/fa';

import { toast } from '@/components/global/toaster';
import { mergeRequestQuery } from '@/lib/queries';
import { onRefreshRequest, refreshRequestQueries } from '@/lib/refresh-request';
import { useShortcuts } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { refreshAge } from '../-lib/refresh-age';

type Props = {
  instanceId: number;
  projectId: number;
  iid: number;
};

/**
 * The "Refresh" button of the request header. It fetches the request again in place: the data on
 * screen stays, so the diff keeps its scroll position, file, thread and tab. The button spins while
 * it fetches, then says "Updated just now" and counts up. A failure shows in the negative colour
 * and leaves the old data. The shortcut and the command menu run the same refresh.
 */
export function RefreshButton({ instanceId, projectId, iid }: Props) {
  const copy = COPY.mr.refresh;
  const queryClient = useQueryClient();
  const { keys, label } = useShortcuts();
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [, setTick] = useState(0);
  const busy = useRef(false);

  // Count up from "just now" without another refresh.
  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 15_000);
    return () => clearInterval(timer);
  }, []);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const detailKey = mergeRequestQuery(instanceId, projectId, iid).queryKey;
    const before = queryClient.getQueryData(detailKey)?.headSha;
    setRunning(true);
    try {
      await refreshRequestQueries(queryClient, instanceId, projectId, iid);
      setFailed(false);
      setUpdatedAt(Date.now());
      const after = queryClient.getQueryData(detailKey)?.headSha;
      if (before && after && before !== after) toast(copy.toastNewCommits);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }, [queryClient, instanceId, projectId, iid, copy.toastNewCommits]);

  useHotkeys(keys('refreshRequest'), () => void refresh(), {
    enabled: Boolean(detail),
    preventDefault: true
  });
  useEffect(() => onRefreshRequest(() => void refresh()), [refresh]);

  if (!detail) return null;
  const text = running
    ? copy.refreshing
    : failed
      ? copy.failed
      : updatedAt === null
        ? null
        : copy.updated(refreshAge(updatedAt));
  const tip = failed ? copy.failedTip : `${copy.action} (${label('refreshRequest')})`;
  return (
    <div className='flex shrink-0 items-center gap-0.5'>
      {text && (
        <span
          role='status'
          className={cn(
            'text-xs tabular-nums',
            failed && !running ? 'text-negative' : 'text-foreground-subtle'
          )}
        >
          {text}
        </span>
      )}
      <button
        type='button'
        onClick={() => void refresh()}
        disabled={running}
        aria-label={copy.action}
        data-tip={tip}
        className='grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors outline-none hover:bg-white/6 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-60 motion-reduce:transition-none'
      >
        {failed && !running ? (
          <FaExclamationTriangle size={12} className='text-negative' />
        ) : (
          <FaSyncAlt
            size={12}
            className={cn(running && 'animate-spin motion-reduce:animate-none')}
          />
        )}
      </button>
    </div>
  );
}
