import { useEffect, useRef, useState, type ComponentType } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useSearch } from '@tanstack/react-router';
import { emit } from '@tauri-apps/api/event';
import { FaBellSlash, FaClock, FaExternalLinkAlt, FaPowerOff } from 'react-icons/fa';

import markUrl from '@/assets/brand/mark-still.png';
import { Avatar } from '@/components/global/avatar';
import { Private } from '@/components/global/private';
import { useRefMark } from '@/hooks/use-ref-mark';
import { useSetting } from '@/hooks/use-setting';
import { useApplyTheme } from '@/hooks/use-theme';
import { formatWhen } from '@/lib/format';
import { hostOf } from '@/lib/hosts';
import { commands, type MergeRequestRow } from '@/lib/ipc';
import { mrKeyOf } from '@/lib/keys';
import { fileNameOf } from '@/lib/paths';
import { toUnixSeconds } from '@/lib/people';
import { inboxQuery, instancesQuery, settingsQuery } from '@/lib/queries';

import { COPY } from '@/constants';

export const Route = createFileRoute('/tray')({ component: TrayWindow });

const copy = COPY.tray.popover;

function reasonOf(row: MergeRequestRow) {
  if (row.hasConflicts) return { text: COPY.inbox.conflicts, tone: 'text-negative' };
  if (row.reason === 'review') return { text: COPY.inbox.reasons.review, tone: 'text-flag' };
  return { text: COPY.inbox.reasons.assigned, tone: 'text-info' };
}

/** One row of the footer and of the menu: an icon, the label, and a hover state. */
function TrayAction({
  icon: Icon,
  label,
  onClick
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      role='menuitem'
      onClick={onClick}
      className='group flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-left text-[13.5px] transition-colors outline-none hover:bg-surface-2 focus-visible:bg-surface-2'
    >
      <Icon className='size-4 shrink-0 text-foreground-muted transition-colors group-hover:text-foreground' />
      <span className='min-w-0 flex-1 truncate'>{label}</span>
    </button>
  );
}

/** The one route of both tray windows. `?menu` is the small menu a right click opens. */
function TrayWindow() {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  return 'menu' in search ? <TrayMenu /> : <TrayPopover />;
}

/** The right-click menu of the tray icon. It is a window, so its focus follows the same rules as the popover. */
function TrayMenu() {
  useApplyTheme();
  const act = async (event: 'tray-snooze-all' | 'tray-pause') => {
    await emit(event);
    await commands.hideTray();
  };
  return (
    <main
      role='menu'
      className='flex h-screen flex-col overflow-hidden bg-card p-1.5 text-foreground ring-1 ring-line-strong'
    >
      <TrayAction
        icon={FaExternalLinkAlt}
        label={copy.open}
        onClick={() => void commands.showMainWindow()}
      />
      <TrayAction icon={FaClock} label={copy.snooze} onClick={() => void act('tray-snooze-all')} />
      <TrayAction icon={FaBellSlash} label={copy.pause} onClick={() => void act('tray-pause')} />
      <span className='mx-2 my-1 h-px shrink-0 bg-surface-3' />
      <TrayAction icon={FaPowerOff} label={copy.quit} onClick={() => void commands.quitApp()} />
    </main>
  );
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
    .filter((row) => (snoozed[mrKeyOf(row)] ?? 0) <= now)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  const hosts = [...new Set(instances.map((instance) => hostOf(instance).label))].join(' · ');
  // This window lives apart from the main one. Read the settings again each time it comes forward.
  const queryClient = useQueryClient();
  useEffect(() => {
    const refresh = () => void queryClient.invalidateQueries({ queryKey: settingsQuery.queryKey });
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [queryClient]);
  // Fit the window to the content, so no empty band sits between the list and the footer.
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = content.current;
    if (!node) return;
    const fit = () =>
      void commands.fitTray(Math.ceil(node.getBoundingClientRect().height)).catch(() => {});
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    window.addEventListener('focus', fit);
    return () => {
      observer.disconnect();
      window.removeEventListener('focus', fit);
    };
  }, []);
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
    <main className='h-screen overflow-hidden bg-card text-foreground ring-1 ring-line-strong'>
      <div ref={content} className='flex flex-col'>
        <header className='flex shrink-0 items-center gap-3 px-4 pt-3.5 pb-2.5'>
          <img src={markUrl} alt='' className='size-8 shrink-0 rounded-lg' draggable={false} />
          <div className='min-w-0 flex-1'>
            <div className='flex items-center gap-2'>
              <h1 className='truncate text-[15px] leading-5 font-semibold whitespace-nowrap'>
                {copy.title}
              </h1>
              <span className='inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-surface-3 px-1.5 text-xs font-medium text-foreground-muted tabular-nums'>
                {waiting.length}
              </span>
            </div>
            {hosts && (
              <p className='truncate text-xs leading-4 text-foreground-subtle' title={hosts}>
                {hosts}
              </p>
            )}
          </div>
        </header>
        <ul className='no-scrollbar flex max-h-[300px] min-h-0 flex-col gap-0.5 overflow-y-auto px-2 pb-2'>
          {waiting.length === 0 && (
            <li className='px-3 py-8 text-center text-[13px] text-foreground-muted'>
              {copy.empty}
            </li>
          )}
          {waiting.slice(0, 6).map((row) => {
            const reason = reasonOf(row);
            return (
              <li key={mrKeyOf(row)}>
                <button
                  type='button'
                  onClick={() => void open(row)}
                  className='flex w-full gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2'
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
                        <Private kind='path'>{fileNameOf(row.projectPath, '')}</Private>{' '}
                        {refMark(row.instanceId, row.iid)}
                      </span>
                      <span className='text-xs text-foreground-subtle tabular-nums'>
                        {formatWhen(toUnixSeconds(row.updatedAt))}
                      </span>
                    </span>
                    <span className='mt-0.5 block truncate text-[14px] font-semibold'>
                      <Private kind='title'>{row.title}</Private>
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
        <nav role='menu' className='shrink-0 border-t border-line p-1.5'>
          <TrayAction icon={FaExternalLinkAlt} label={copy.open} onClick={() => void open()} />
          <TrayAction
            icon={FaClock}
            label={copy.snooze}
            onClick={() => void act('tray-snooze-all')}
          />
          <TrayAction
            icon={FaBellSlash}
            label={copy.pause}
            onClick={() => void act('tray-pause')}
          />
        </nav>
      </div>
    </main>
  );
}
