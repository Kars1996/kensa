import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react';

import {
  FaChevronLeft,
  FaChevronRight,
  FaCodeBranch,
  FaFolderOpen,
  FaRegCircle,
  FaThumbtack,
  FaTimes
} from 'react-icons/fa';
import type { IconType } from 'react-icons';

import { RowMenu } from '@/components/global/row-menu';
import { useInboxRows } from '@/hooks/use-focus';
import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { useRefMark } from '@/hooks/use-ref-mark';
import { useSetting } from '@/hooks/use-setting';
import { useTabs } from '@/hooks/use-tabs';
import { rowKey } from '@/lib/notify';
import { SIDEBAR_PAGES } from '@/lib/sidebar-items';
import { useShortcuts } from '@/lib/shortcuts';
import type { Tab } from '@/lib/tabs-model';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const KIND_ICON = {
  request: FaCodeBranch,
  issue: FaRegCircle,
  repo: FaFolderOpen,
  page: FaRegCircle
} as const;

/** A page tab uses the icon of its sidebar item. */
const PAGE_ICON: Record<string, IconType> = Object.fromEntries(
  SIDEBAR_PAGES.map((page) => [`page:${page.id}`, page.icon])
);
const DRAG_THRESHOLD = 5;

type Drag = { key: string; dx: number; over: string | null };

type Actions = ReturnType<typeof useTabs>;

type ItemProps = {
  tab: Tab;
  actions: Actions;
  title: string;
  active: boolean;
  unread: boolean;
  drag: Drag | null;
  register: (key: string, element: HTMLElement | null) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>, key: string) => void;
};

function TabItem({
  tab,
  actions,
  title,
  active,
  unread,
  drag,
  register,
  onPointerDown
}: ItemProps) {
  const { activate, close, closeOther, closeRight, pin, tabs } = actions;
  const Icon = PAGE_ICON[tab.key] ?? KIND_ICON[tab.kind];
  const dragging = drag?.key === tab.key;
  const copy = COPY.tabs;
  const closeLabel = useShortcuts().label('tabClose');
  const index = tabs.findIndex((item) => item.key === tab.key);
  // A line shows where a dragged tab will land.
  const dropSide =
    drag && drag.over === tab.key && drag.key !== tab.key
      ? tabs.findIndex((item) => item.key === drag.key) < index
        ? 'right'
        : 'left'
      : null;
  return (
    <RowMenu
      // Tabs share the whole strip evenly, up to a most width. Below a least width the strip scrolls.
      className={cn(
        'flex',
        tab.pinned ? 'w-8 shrink-0' : 'max-w-[260px] min-w-[120px] flex-[1_1_180px]'
      )}
      items={() => [
        { label: tab.pinned ? copy.unpin : copy.pin, onSelect: () => pin(tab.key) },
        { label: copy.copyLink, onSelect: () => void navigator.clipboard.writeText(tab.path) },
        'separator',
        { label: copy.close, shortcut: closeLabel, onSelect: () => close(tab.key) },
        {
          label: copy.closeOthers,
          hidden: tabs.length < 2,
          onSelect: () => closeOther(tab.key)
        },
        {
          label: copy.closeRight,
          hidden: index === tabs.length - 1,
          onSelect: () => closeRight(tab.key)
        }
      ]}
    >
      <div
        ref={(element) => register(tab.key, element)}
        role='tab'
        tabIndex={0}
        aria-selected={active}
        data-tip={title}
        data-tab-key={tab.key}
        onPointerDown={(event) => onPointerDown(event, tab.key)}
        // A middle click closes, like a browser. The press itself would start auto-scroll.
        onMouseDown={(event) => event.button === 1 && event.preventDefault()}
        onAuxClick={(event) => {
          if (event.button !== 1) return;
          event.preventDefault();
          close(tab.key);
        }}
        onClick={() => activate(tab)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            activate(tab);
          }
        }}
        style={dragging ? { transform: `translateX(${drag.dx}px)` } : undefined}
        className={cn(
          'group/tab relative flex h-7 min-w-0 cursor-default items-center gap-2 rounded-lg text-[12.5px] whitespace-nowrap select-none',
          'transition-colors outline-none focus-visible:ring-2 focus-visible:ring-line-strong',
          tab.pinned ? 'w-8 justify-center' : 'w-full pr-1.5 pl-2.5',
          active
            ? 'bg-card text-foreground ring-1 ring-line shadow-[inset_0_1px_0_color-mix(in_srgb,var(--color-white)_4%,transparent)]'
            : 'text-foreground-muted hover:bg-surface-2 hover:text-foreground',
          dragging && 'z-10 opacity-90 shadow-md'
        )}
      >
        {dropSide && (
          <span
            aria-hidden
            className={cn(
              'absolute inset-y-0.5 w-0.5 rounded-full bg-info',
              dropSide === 'left' ? '-left-1' : '-right-1'
            )}
          />
        )}
        {tab.pinned ? (
          <span className='relative grid place-items-center'>
            <Icon size={12} className='text-foreground-subtle' />
            <FaThumbtack size={7} className='absolute -right-1.5 -bottom-1 text-foreground-muted' />
          </span>
        ) : (
          <>
            <Icon size={11} className='shrink-0 text-foreground-subtle' />
            <span className='min-w-0 flex-1 truncate'>{title}</span>
            {unread && !active && (
              <span
                aria-label={copy.unread}
                className='size-1.5 shrink-0 rounded-full bg-negative group-hover/tab:hidden'
              />
            )}
            <button
              type='button'
              aria-label={copy.close}
              tabIndex={-1}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                close(tab.key);
              }}
              className={cn(
                'grid size-4 shrink-0 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground',
                active ? 'opacity-100' : 'opacity-0 group-hover/tab:opacity-100'
              )}
            >
              <FaTimes size={9} />
            </button>
          </>
        )}
        {tab.pinned && unread && !active && (
          <span
            aria-label={copy.unread}
            className='absolute top-0.5 right-0.5 size-1.5 rounded-full bg-negative'
          />
        )}
      </div>
    </RowMenu>
  );
}

/**
 * The strip of open tabs. It scrolls when there are more tabs than room, and a tab can be dragged
 * to a new place inside its group. The empty space beside it stays a drag area for the window.
 */
export function TabStrip({ className }: { className?: string }) {
  const actions = useTabs();
  const { tabs, activeKey, move } = actions;
  const { data: rows = [] } = useInboxRows();
  const mark = useRefMark();
  const [unread] = useSetting('unread');
  const reduceMotion = useReduceMotion();
  const scroller = useRef<HTMLDivElement>(null);
  const elements = useRef(new Map<string, HTMLElement>());
  const [overflow, setOverflow] = useState({ left: false, right: false });
  const [drag, setDrag] = useState<Drag | null>(null);

  const register = useCallback((key: string, element: HTMLElement | null) => {
    if (element) elements.current.set(key, element);
    else elements.current.delete(key);
  }, []);

  const measure = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    const left = element.scrollLeft > 1;
    const right = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
    setOverflow((old) => (old.left === left && old.right === right ? old : { left, right }));
  }, []);
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', measure);
    };
  }, [measure, tabs.length]);

  // The tab in view stays in view, also when it was picked with a key.
  useEffect(() => {
    if (!activeKey) return;
    elements.current.get(activeKey)?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: reduceMotion ? 'auto' : 'smooth'
    });
  }, [activeKey, reduceMotion, tabs.length]);

  // A mouse wheel scrolls the strip sideways.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (event.deltaX !== 0 || element.scrollWidth <= element.clientWidth) return;
      element.scrollLeft += event.deltaY;
      event.preventDefault();
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const scrollBy = (direction: -1 | 1) =>
    scroller.current?.scrollBy({
      left: direction * 240,
      behavior: reduceMotion ? 'auto' : 'smooth'
    });

  const overOf = (x: number, fromKey: string): string | null => {
    for (const [key, element] of elements.current) {
      const box = element.getBoundingClientRect();
      if (x >= box.left && x <= box.right) return key === fromKey ? null : key;
    }
    return null;
  };
  const startDrag = (event: ReactPointerEvent<HTMLElement>, key: string) => {
    if (event.button !== 0) return;
    const startX = event.clientX;
    const box = elements.current.get(key)?.getBoundingClientRect();
    const bounds = scroller.current?.getBoundingClientRect();
    let started = false;
    const onMove = (move: PointerEvent) => {
      const raw = move.clientX - startX;
      // The tab stays inside the strip, so it never slides under the buttons or gets cut off.
      const dx =
        box && bounds ? Math.min(Math.max(raw, bounds.left - box.left), bounds.right - box.right) : raw;
      if (!started && Math.abs(raw) < DRAG_THRESHOLD) return;
      started = true;
      setDrag({ key, dx, over: overOf(move.clientX, key) });
    };
    const finish = (up: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      if (!started) return;
      const over = overOf(up.clientX, key);
      setDrag(null);
      if (over && up.type === 'pointerup') move(key, over);
      // The click that ends a drag must not open the tab again.
      const swallow = (click: MouseEvent) => click.stopPropagation();
      window.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', swallow, true), 0);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const unreadKeys = new Set(unread);
  const info = new Map<string, { title: string; unread: boolean }>();
  for (const row of rows) {
    info.set(`request:${row.instanceId}:${row.projectId}:${row.iid}`, {
      title: row.title,
      unread: unreadKeys.has(rowKey(row))
    });
  }

  if (tabs.length === 0) return null;
  return (
    <div
      data-tauri-drag-region
      className={cn('flex min-w-0 flex-1 items-center gap-0.5', className)}
    >
      {overflow.left && (
        <button
          type='button'
          aria-label={COPY.tabs.scrollLeft}
          onClick={() => scrollBy(-1)}
          className='grid size-6 shrink-0 place-items-center rounded-md text-foreground-subtle hover:bg-surface-2 hover:text-foreground'
        >
          <FaChevronLeft size={9} />
        </button>
      )}
      <div
        ref={scroller}
        role='tablist'
        aria-label={COPY.tabs.strip}
        data-tauri-drag-region
        className='no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overflow-y-hidden px-0.5 py-1.5'
      >
        {tabs.map((tab) => {
          const known = info.get(tab.key);
          const name =
            known?.title ??
            (tab.title ||
              (tab.kind === 'page'
                ? SIDEBAR_PAGES.find((page) => `page:${page.id}` === tab.key)?.label
                : undefined) ||
              COPY.tabs.kinds[tab.kind]);
          const parts = tab.key.split(':');
          const label =
            tab.kind === 'request' ? `${mark(Number(parts[1]), Number(parts[3]))} ${name}` : name;
          return (
            <TabItem
              key={tab.key}
              tab={tab}
              actions={actions}
              title={label}
              active={tab.key === activeKey}
              unread={known?.unread ?? false}
              drag={drag}
              register={register}
              onPointerDown={startDrag}
            />
          );
        })}
      </div>
      {overflow.right && (
        <button
          type='button'
          aria-label={COPY.tabs.scrollRight}
          onClick={() => scrollBy(1)}
          className='grid size-6 shrink-0 place-items-center rounded-md text-foreground-subtle hover:bg-surface-2 hover:text-foreground'
        >
          <FaChevronRight size={9} />
        </button>
      )}
    </div>
  );
}
