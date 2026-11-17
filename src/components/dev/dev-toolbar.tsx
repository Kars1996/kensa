import { useEffect, useRef, useState } from 'react';

import { AnimatePresence, motion } from 'motion/react';
import { FaTimes, FaTrash } from 'react-icons/fa';

import { isMac } from '@/lib/platform';
import { cn } from '@/lib/utils';

import { COPY, DEV_DRAWER_HEIGHT, DEV_TOOLBAR_FOOTER_HEIGHT, SHORTCUTS } from '@/constants';

const TABS = ['network', 'sync', 'cache', 'flags', 'logs', 'performance'] as const;
type Tab = (typeof TABS)[number];

const EASE = [0.22, 1, 0.36, 1] as const;
const NETWORK_GRID = 'grid grid-cols-[96px_48px_minmax(0,1fr)_44px_64px_60px_52px] gap-2.5';

// Placeholder numbers until the Rust core reports real ones.
const STATS = { requests: 0, failed: 0, sync: 'idle', cacheMb: 0, flags: 0 };

/** Frames per second over a short window, measured on the real UI thread. */
function useFps() {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      frames += 1;
      if (now - last >= 500) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return fps;
}

function NetworkTable() {
  const columns = COPY.devToolbar.columns;
  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div
        className={cn(
          NETWORK_GRID,
          'h-6.5 items-center px-3 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]'
        )}
      >
        <span>{columns.time}</span>
        <span>{columns.method}</span>
        <span>{columns.endpoint}</span>
        <span>{columns.status}</span>
        <span className='text-right'>{columns.duration}</span>
        <span className='text-right'>{columns.size}</span>
        <span>{columns.from}</span>
      </div>
      <p className='p-4 text-xs text-foreground-subtle'>{COPY.devToolbar.empty.network}</p>
    </div>
  );
}

type DrawerProps = { tab: Tab; onTab: (tab: Tab) => void; onClose: () => void };

function DevDrawer({ tab, onTab, onClose }: DrawerProps) {
  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: DEV_DRAWER_HEIGHT, opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.28, ease: EASE }}
      className='mx-2 mt-1.5 flex shrink-0 flex-col overflow-hidden rounded-t-xl rounded-b-sm bg-well ring-1 ring-white/8'
    >
      <div className='flex h-9.5 shrink-0 items-center gap-1 px-2 shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]'>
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
          className='grid size-6.5 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-white/6 hover:text-foreground'
        >
          <FaTrash size={11} />
        </button>
        <button
          type='button'
          aria-label={COPY.devToolbar.closeDrawer}
          onClick={onClose}
          className='grid size-6.5 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-white/6 hover:text-foreground'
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
          ) : (
            <p className='p-4 text-xs text-foreground-subtle'>{COPY.devToolbar.empty[tab]}</p>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

type ChipProps = {
  children: React.ReactNode;
  tone?: 'muted' | 'good' | 'bad';
  active?: boolean;
  onClick?: () => void;
};

const TONE = { muted: 'text-foreground-muted', good: 'text-positive', bad: 'text-negative' };

function Chip({ children, tone = 'muted', active, onClick }: ChipProps) {
  const className = cn(
    'inline-flex h-[22px] items-center gap-1.5 rounded-md px-2 font-mono text-[11.5px] whitespace-nowrap transition-colors',
    TONE[tone],
    onClick && 'hover:bg-white/6',
    active && 'bg-white/8 ring-1 ring-white/8'
  );
  return onClick ? (
    <button type='button' onClick={onClick} className={className}>
      {children}
    </button>
  ) : (
    <span className={className}>{children}</span>
  );
}

function Divider() {
  return <span className='mx-0.75 h-3 w-px bg-white/9' />;
}

/**
 * Debug-only toolbar along the bottom of the window. It reserves its own height through
 * `--shell-bottom` so the fixed sidebar stops above it. Mount and unmount it inside
 * AnimatePresence so it slides in and out.
 */
export function DevToolbar() {
  const [tab, setTab] = useState<Tab | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const fps = useFps();
  const toggle = (id: Tab) => setTab((current) => (current === id ? null : id));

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
        {tab && <DevDrawer key='drawer' tab={tab} onTab={setTab} onClose={() => setTab(null)} />}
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
          API {STATS.requests}
          {STATS.failed > 0 && <span className='text-negative'>· {STATS.failed} failed</span>}
        </Chip>
        <Chip onClick={() => toggle('sync')}>
          <span className='size-1.5 rounded-full bg-positive' />
          sync {STATS.sync}
        </Chip>
        <Chip onClick={() => toggle('cache')}>cache {STATS.cacheMb} MB</Chip>
        <Divider />
        <Chip tone={fps >= 55 ? 'good' : 'bad'} onClick={() => toggle('performance')}>
          {COPY.devToolbar.diffIdle} · {fps} fps
        </Chip>
        <Chip onClick={() => toggle('flags')}>{STATS.flags} flags</Chip>
        <span className='flex-1' />
        <Chip>
          <kbd className='rounded bg-[#2a2a28] px-1.5 text-[11px] text-foreground-muted'>
            {isMac ? SHORTCUTS.devToolbar.mac : SHORTCUTS.devToolbar.other}
          </kbd>{' '}
          {COPY.devToolbar.hide}
        </Chip>
      </footer>
    </motion.div>
  );
}
