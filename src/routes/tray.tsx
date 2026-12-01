import { useEffect, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { emit } from '@tauri-apps/api/event';

import markUrl from '@/assets/brand/mark-still.png';
import { Avatar } from '@/components/global/avatar';
import { useRefMark } from '@/hooks/use-ref-mark';
import { useSetting } from '@/hooks/use-setting';
import { useApplyTheme } from '@/hooks/use-theme';
import { formatAge } from '@/lib/format';
import { hostOf } from '@/lib/hosts';
import { commands, type MergeRequestRow } from '@/lib/ipc';
import { toUnixSeconds } from '@/lib/people';
import { inboxQuery, instancesQuery } from '@/lib/queries';

import { COPY } from '@/constants';

export const Route = createFileRoute('/tray')({ component: TrayPopover });

const copy = COPY.tray.popover;

function reasonOf(row: MergeRequestRow) {
  if (row.hasConflicts) return { text: COPY.inbox.conflicts, tone: 'text-negative' };
  if (row.reason === 'review') return { text: COPY.inbox.reasons.review, tone: 'text-[#FF8156]' };
  return { text: COPY.inbox.reasons.assigned, tone: 'text-info' };
}

/**
 * The window that opens beside the tray icon: what is waiting on you, with the quick actions.
 * It is a window of its own, so it only reads the saved list and tells the main window what to do.
 */
function TrayPopover() {
  useApplyTheme();
  const { data: rows = [] } = useQuery({
    ...inboxQuery,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 30_000
  });
  const { data: instances = [] } = useQuery(instancesQuery);
  const refMark = useRefMark();
  const [snoozed] = useSetting('snoozed');
  // The clock moves while the popover stays open, so a snooze that ends brings its request back.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const waiting = rows
    .filter((row) => row.reason === 'review' || row.reason === 'assigned')
    .filter((row) => (snoozed[`${row.instanceId}:${row.projectId}:${row.iid}`] ?? 0) <= now)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  const hosts = [...new Set(instances.map((instance) => hostOf(instance).label))].join(' · ');
  const open = async (row?: MergeRequestRow) => {
    await commands.showMainWindow();
    if (row) {
      await emit('tray-open', {
        instance: String(row.instanceId),
        project: String(row.projectId),
        iid: String(row.iid)
      });
    }
  };
  const act = async (event: 'tray-snooze-all' | 'tray-pause') => {
    await emit(event);
    await commands.hideTray();
  };
  return (
    <main className='flex h-screen flex-col overflow-hidden bg-card text-foreground ring-1 ring-white/10'>
      <header className='flex h-14 shrink-0 items-center gap-3 px-4'>
        <img src={markUrl} alt='' className='size-7 rounded-lg' draggable={false} />
        <h1 className='text-[15px] font-semibold'>{copy.title}</h1>
        <span className='text-sm text-foreground-subtle tabular-nums'>{waiting.length}</span>
        <span className='flex-1' />
        <span className='text-xs text-foreground-subtle'>{hosts}</span>
      </header>
      <ul className='no-scrollbar flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2'>
        {waiting.length === 0 && (
          <li className='px-3 py-10 text-center text-[13px] text-foreground-muted'>{copy.empty}</li>
        )}
        {waiting.slice(0, 6).map((row) => {
          const reason = reasonOf(row);
          return (
            <li key={`${row.instanceId}:${row.projectId}:${row.iid}`}>
              <button
                type='button'
                onClick={() => void open(row)}
                className='flex w-full gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/6'
              >
                <Avatar
                  name={row.author.name}
                  instanceId={row.instanceId}
                  src={row.author.avatarUrl}
                  size={32}
                  className='mt-0.5'
                />
                <span className='min-w-0 flex-1'>
                  <span className='flex items-center gap-2'>
                    <span className='min-w-0 flex-1 truncate font-mono text-xs text-foreground-muted'>
                      {row.projectPath.split('/').pop()} {refMark(row.instanceId, row.iid)}
                    </span>
                    <span className='text-xs text-foreground-subtle tabular-nums'>
                      {formatAge(toUnixSeconds(row.updatedAt))}
                    </span>
                  </span>
                  <span className='mt-0.5 block truncate text-[14px] font-semibold'>
                    {row.title}
                  </span>
                  <span className={`mt-0.5 block truncate text-[13px] ${reason.tone}`}>
                    {reason.text}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <nav className='shrink-0 border-t border-white/8 p-2'>
        {[
          { label: copy.open, run: () => void open() },
          { label: copy.snooze, run: () => void act('tray-snooze-all') },
          { label: copy.pause, run: () => void act('tray-pause') }
        ].map((item) => (
          <button
            key={item.label}
            type='button'
            onClick={item.run}
            className='flex h-10 w-full items-center rounded-lg px-3 text-left text-[14px] transition-colors hover:bg-white/6'
          >
            {item.label}
          </button>
        ))}
      </nav>
    </main>
  );
}
