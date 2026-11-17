import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { AnimatePresence } from 'motion/react';

import { DevToolbar } from '@/components/dev/dev-toolbar';
import { CommandMenu } from '@/components/global/command-menu';
import { ErrorDialog } from '@/components/global/error-dialog';
import { LightboxProvider } from '@/components/global/lightbox';
import { Sidebar } from '@/components/global/sidebar';
import { CollapsedToolbarMac } from '@/components/global/title-bar-mac';
import { TitleBarWin } from '@/components/global/title-bar-win';
import { TooltipLayer } from '@/components/global/tooltip-layer';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { useInboxSync } from '@/hooks/use-inbox-sync';
import { useShellShortcuts } from '@/hooks/use-shell-shortcuts';
import { isMac } from '@/lib/platform';
import { settingsQuery } from '@/lib/queries';
import { ShellProvider, useShell } from '@/lib/shell-context';
import { cn } from '@/lib/utils';

import { WIN_TITLE_BAR_HEIGHT } from '@/constants';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // Load settings before the first paint so the shell opens at the saved size.
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsQuery),
  component: RootLayout
});

function RootLayout() {
  return (
    <ShellProvider>
      <LightboxProvider>
        <Shell />
      </LightboxProvider>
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
  useInboxSync();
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
            'mr-2 mb-2 min-w-0 flex-1 overflow-hidden rounded-[14px] bg-inset ring-1 ring-white/6',
            isMac && 'mt-2',
            sidebarCollapsed && 'ml-2'
          )}
        >
          {isMac && sidebarCollapsed && <CollapsedToolbarMac />}
          <Outlet />
        </SidebarInset>
      </SidebarProvider>
      <CommandMenu />
      <ErrorDialog />
      <TooltipLayer />
      <AnimatePresence initial={false}>
        {import.meta.env.DEV && devToolbarVisible && <DevToolbar key='dev' />}
      </AnimatePresence>
    </div>
  );
}
