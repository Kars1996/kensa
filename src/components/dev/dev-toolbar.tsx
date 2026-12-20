import { useEffect, useRef, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { FaTimes, FaTrash } from 'react-icons/fa';

import { CachePanel } from '@/components/dev/cache-panel';
import { FlagsPanel } from '@/components/dev/flags-panel';
import { PerformancePanel } from '@/components/dev/performance-panel';
import { onDevTab, takePendingDevTab } from '@/lib/dev-link';
import { commands } from '@/lib/ipc';
import { isMac } from '@/lib/platform';
import { devLogsQuery, networkLogQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';

import { COPY, DEV_DRAWER_HEIGHT, DEV_TOOLBAR_FOOTER_HEIGHT, SHORTCUTS } from '@/constants';

import {
  CacheChip,
  Chip,
  Divider,
  FpsChip,
  IssuesFixturesChip,
  OnboardingChip,
  SyncChip
} from './dev-chips';
import { LogsTable } from './logs-panel';
import { NetworkTable } from './network-panel';
import { SyncPanel } from './sync-panel';

const TABS = ['network', 'sync', 'cache', 'flags', 'logs', 'performance'] as const;

type Tab = (typeof TABS)[number];

const EASE = [0.22, 1, 0.36, 1] as const;

type DrawerProps = {
  tab: Tab;
  onTab: (tab: Tab) => void;
  onClose: () => void;
  onClear: () => void;
};

function DevDrawer({ tab, onTab, onClose, onClear }: DrawerProps) {
  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: DEV_DRAWER_HEIGHT, opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.28, ease: EASE }}
      className='mx-2 mt-1.5 flex shrink-0 flex-col overflow-hidden rounded-t-xl rounded-b-sm bg-well ring-1 ring-line'
    >
      <div className='flex h-9.5 shrink-0 items-center gap-1 px-2 edge-b'>
        {TABS.map((id) => (
          <button
            key={id}
            type='button'
            onClick={() => onTab(id)}
            className={cn(
              'inline-flex h-6.5 items-center rounded-[7px] px-2.5 text-[12.5px] text-foreground-muted transition-colors hover:text-foreground',
              tab === id && 'bg-secondary text-foreground'
            )}
          >
            {COPY.devToolbar.tabs[id]}
          </button>
        ))}
        <span className='flex-1' />
        <button
          type='button'
          aria-label={COPY.devToolbar.clear}
          onClick={onClear}
          className='grid size-6.5 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-surface-2 hover:text-foreground'
        >
          <FaTrash size={11} />
        </button>
        <button
          type='button'
          aria-label={COPY.devToolbar.closeDrawer}
          onClick={onClose}
          className='grid size-6.5 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-surface-2 hover:text-foreground'
        >
          <FaTimes size={12} />
        </button>
      </div>
      <AnimatePresence mode='wait' initial={false}>
        <motion.div
          key={tab}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          className='flex min-h-0 flex-1 flex-col'
        >
          {tab === 'network' ? (
            <NetworkTable />
          ) : tab === 'logs' ? (
            <LogsTable />
          ) : tab === 'sync' ? (
            <SyncPanel />
          ) : tab === 'cache' ? (
            <CachePanel />
          ) : tab === 'flags' ? (
            <FlagsPanel />
          ) : tab === 'performance' ? (
            <PerformancePanel />
          ) : (
            <p className='p-4 text-xs text-foreground-subtle'>{COPY.devToolbar.empty[tab]}</p>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

/**
 * Debug-only toolbar along the bottom of the window. It reserves its own height through
 * `--shell-bottom` so the fixed sidebar stops above it. Mount and unmount it inside
 * AnimatePresence so it slides in and out.
 */
export function DevToolbar() {
  // A screen can ask for a tab before the toolbar mounts, such as the network log after a failed load.
  const [tab, setTab] = useState<Tab | null>(takePendingDevTab);
  const rootRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const { data: logs = [] } = useQuery(devLogsQuery);
  const failedLogs = logs.filter((entry) => !entry.ok).length;
  const { data: requests = [] } = useQuery(networkLogQuery);
  const failedRequests = requests.filter(
    (entry) => entry.status === 0 || entry.status >= 400
  ).length;
  const clear = () => {
    if (tab === 'network') {
      void commands
        .clearNetworkLog()
        .then(() => queryClient.invalidateQueries({ queryKey: queryKeys.networkLog }));
    }
    if (tab === 'logs') {
      void commands
        .clearDevLogs()
        .then(() => queryClient.invalidateQueries({ queryKey: queryKeys.devLogs }));
    }
  };
  const toggle = (id: Tab) => setTab((current) => (current === id ? null : id));

  useEffect(() => onDevTab(setTab), []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const publish = () =>
      document.documentElement.style.setProperty('--shell-bottom', `${root.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(root);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--shell-bottom');
    };
  }, []);

  return (
    <motion.div
      ref={rootRef}
      initial={{ height: 0 }}
      animate={{ height: 'auto' }}
      exit={{ height: 0 }}
      transition={{ duration: 0.28, ease: EASE }}
      className='shrink-0 overflow-hidden'
    >
      <AnimatePresence initial={false}>
        {tab && (
          <DevDrawer
            key='drawer'
            tab={tab}
            onTab={setTab}
            onClose={() => setTab(null)}
            onClear={clear}
          />
        )}
      </AnimatePresence>
      <footer
        className='flex items-center gap-0.5 px-2'
        style={{ height: DEV_TOOLBAR_FOOTER_HEIGHT }}
      >
        <span className='mr-1 inline-flex h-5 items-center rounded-[5px] bg-warning/15 px-2 font-mono text-[11px] font-semibold text-warning'>
          {COPY.devToolbar.badge}
        </span>
        <Chip>
          {__APP_VERSION__}-dev · {__GIT_HASH__}
        </Chip>
        <Divider />
        <Chip active={tab === 'network'} onClick={() => toggle('network')}>
          API {requests.length}
          {failedRequests > 0 && <span className='text-negative'>· {failedRequests} failed</span>}
        </Chip>
        <SyncChip onClick={() => toggle('sync')} />
        <Chip active={tab === 'logs'} onClick={() => toggle('logs')}>
          logs {logs.length}
          {failedLogs > 0 && <span className='text-negative'>· {failedLogs} failed</span>}
        </Chip>
        <CacheChip onClick={() => toggle('cache')} />
        <Divider />
        <FpsChip onClick={() => toggle('performance')} />
        <Divider />
        <OnboardingChip />
        <IssuesFixturesChip />
        <Chip onClick={() => toggle('flags')}>Flags</Chip>
        <span className='flex-1' />
        <Chip>
          <kbd className='kbd-chip'>
            {isMac ? SHORTCUTS.devToolbar.mac : SHORTCUTS.devToolbar.other}
          </kbd>{' '}
          {COPY.devToolbar.hide}
        </Chip>
      </footer>
    </motion.div>
  );
}
