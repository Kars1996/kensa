import { useCallback, type PointerEvent as ReactPointerEvent } from 'react';

import { Link, useLocation } from '@tanstack/react-router';
import type { IconType } from 'react-icons';
import { FaCog, FaInbox } from 'react-icons/fa';

import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem
} from '@/components/ui/sidebar';
import { isMac } from '@/lib/platform';
import { useShell } from '@/lib/shell-context';
import { cn } from '@/lib/utils';

import { COPY, SIDEBAR_COLLAPSE_AT, SIDEBAR_WIDTH } from '@/constants';

import { SidebarTopRowMac } from './title-bar-mac';

const DRAG_THRESHOLD = 3;
const HIGHLIGHT_TOP = isMac ? 22 : 14;
const HIGHLIGHT_BOTTOM = 22;

type ItemProps = { to: '/inbox' | '/settings'; icon: IconType; label: string };

function SidebarItem({ to, icon: Icon, label }: ItemProps) {
  const { pathname } = useLocation();
  const active = pathname === to || pathname.startsWith(`${to}/`);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        render={<Link to={to} />}
        className={cn(
          'h-8 gap-2.5 rounded-lg px-2.5 text-[13px] text-foreground-muted',
          'hover:bg-sidebar-accent hover:text-foreground',
          // The top line is the design's sheen: a 1px highlight on the active row.
          'data-active:bg-sidebar-active data-active:font-medium data-active:text-foreground',
          'data-active:shadow-[inset_0_1px_0_rgba(255,255,255,0.045)]'
        )}
      >
        <Icon size={14} />
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function ResizeHandle() {
  const { setSidebarCollapsed, setSidebarWidth, setSidebarDragging } = useShell();

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const handle = event.currentTarget;
      handle.setPointerCapture(event.pointerId);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      const startX = event.clientX;
      let rawX = startX;
      let moved = false;

      const onMove = (moveEvent: PointerEvent) => {
        rawX = moveEvent.clientX;
        if (!moved && Math.abs(rawX - startX) < DRAG_THRESHOLD) return;
        moved = true;
        setSidebarDragging(true);
        setSidebarWidth(rawX, false);
      };
      const end = () => {
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
        document.body.style.removeProperty('cursor');
        document.body.style.removeProperty('user-select');
        setSidebarDragging(false);
        // A press without a drag is a click: collapse.
        if (!moved || rawX < SIDEBAR_COLLAPSE_AT) setSidebarCollapsed(true);
        else setSidebarWidth(rawX);
      };
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    },
    [setSidebarCollapsed, setSidebarDragging, setSidebarWidth]
  );

  return (
    <div
      role='separator'
      aria-orientation='vertical'
      aria-label={COPY.sidebar.resize}
      onPointerDown={onPointerDown}
      onDoubleClick={() => setSidebarWidth(SIDEBAR_WIDTH)}
      className='group/handle absolute inset-y-0 right-0 z-30 w-1.5 cursor-col-resize touch-none group-data-[collapsible=offcanvas]:pointer-events-none group-data-[collapsible=offcanvas]:hidden'
    >
      <span
        style={{ top: HIGHLIGHT_TOP, bottom: HIGHLIGHT_BOTTOM }}
        className='absolute right-0 w-px bg-transparent transition-colors duration-150 group-hover/handle:bg-white/20 group-active/handle:bg-info/60'
      />
    </div>
  );
}

export function Sidebar() {
  return (
    <SidebarRoot aria-label={COPY.sidebar.label}>
      <SidebarHeader className='p-2 pb-0'>
        {isMac && <SidebarTopRowMac />}
        {isMac && <div className='h-1.5' />}
      </SidebarHeader>
      <SidebarContent className='p-2'>
        <SidebarGroup className='p-0'>
          <SidebarMenu className='gap-0.5'>
            <SidebarItem to='/inbox' icon={FaInbox} label={COPY.sidebar.reviewRequests} />
            <SidebarItem to='/settings' icon={FaCog} label={COPY.sidebar.settings} />
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className='p-2'>
        <div className='flex h-8 items-center gap-2 rounded-lg bg-[#141413] px-2.5 text-xs text-foreground-muted ring-1 ring-white/5'>
          <span className='size-1.5 rounded-full bg-foreground-subtle' />
          {COPY.sidebar.notSynced}
        </div>
      </SidebarFooter>
      <ResizeHandle />
    </SidebarRoot>
  );
}
