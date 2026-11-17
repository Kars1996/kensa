import { createRootRoute, Outlet } from '@tanstack/react-router';
import { AnimatePresence } from 'motion/react';

import { DevToolbar } from '@/components/dev/dev-toolbar';
import { Sidebar } from '@/components/global/sidebar';
import { CollapsedToolbarMac } from '@/components/global/title-bar-mac';
import { TitleBarWin } from '@/components/global/title-bar-win';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { useShellShortcuts } from '@/hooks/use-shell-shortcuts';
import { isMac } from '@/lib/platform';
import { ShellProvider, useShell } from '@/lib/shell-context';
import { cn } from '@/lib/utils';

import { WIN_TITLE_BAR_HEIGHT } from '@/constants';

export const Route = createRootRoute({ component: RootLayout });

function RootLayout() {
  return (
    <ShellProvider>
      <Shell />
    </ShellProvider>
  );
}

function Shell() {
  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    sidebarWidth,
    sidebarDragging,
    devToolbarVisible
  } = useShell();
  useShellShortcuts();
  return (
    <div className='flex h-screen flex-col bg-background'>
      {!isMac && <TitleBarWin />}
      <SidebarProvider
        open={!sidebarCollapsed}
        onOpenChange={(open) => setSidebarCollapsed(!open)}
        data-dragging={sidebarDragging || undefined}
        className={cn(
          'min-h-0 flex-1',
          // No width animation while the edge follows the pointer.
          'data-dragging:[&_[data-slot=sidebar-container]]:transition-none data-dragging:[&_[data-slot=sidebar-gap]]:transition-none'
        )}
        style={
          {
            '--sidebar-width': `${sidebarWidth}px`,
            '--shell-top': isMac ? '0px' : `${WIN_TITLE_BAR_HEIGHT}px`
          } as React.CSSProperties
        }
      >
        <Sidebar />
        <SidebarInset
          className={cn(
            'mr-2 mb-2 min-w-0 flex-1 overflow-hidden rounded-[14px] bg-inset ring-1 ring-white/6 transition-[margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
            isMac && 'mt-2',
            sidebarCollapsed && 'ml-2'
          )}
        >
          {isMac && sidebarCollapsed && <CollapsedToolbarMac />}
          <Outlet />
        </SidebarInset>
      </SidebarProvider>
      <AnimatePresence initial={false}>
        {import.meta.env.DEV && devToolbarVisible && <DevToolbar key='dev' />}
      </AnimatePresence>
    </div>
  );
}
