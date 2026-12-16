import { useCallback, type PointerEvent as ReactPointerEvent } from 'react';

import { useShellActions } from '@/lib/shell-context';
import { clampSidebarWidth } from '@/lib/sidebar-width';

import { COPY, SIDEBAR_COLLAPSE_AT, SIDEBAR_WIDTH } from '@/constants';

import { DRAG_THRESHOLD } from './local-repos';
import { HIGHLIGHT_BOTTOM, HIGHLIGHT_TOP } from './sidebar-item';

export function ResizeHandle() {
  const { setSidebarCollapsed, setSidebarWidth, setSidebarDragging } = useShellActions();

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
      const wrapper = document.querySelector<HTMLElement>('[data-slot="sidebar-wrapper"]');

      const onMove = (moveEvent: PointerEvent) => {
        rawX = moveEvent.clientX;
        if (!moved && Math.abs(rawX - startX) < DRAG_THRESHOLD) return;
        moved = true;
        setSidebarDragging(true);
        // Write the width straight to the page. React renders once, when the drag ends.
        wrapper?.style.setProperty('--sidebar-width', `${clampSidebarWidth(rawX)}px`);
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
