import { createRootRoute, Outlet } from '@tanstack/react-router';

import { Sidebar } from '@/components/global/sidebar';
import { CollapsedToolbarMac } from '@/components/global/title-bar-mac';
import { TitleBarWin } from '@/components/global/title-bar-win';
import { useShellShortcuts } from '@/hooks/use-shell-shortcuts';
import { isMac } from '@/lib/platform';
import { ShellProvider, useShell } from '@/lib/shell-context';
import { cn } from '@/lib/utils';

export const Route = createRootRoute({ component: RootLayout });

function RootLayout() {
  return (
    <ShellProvider>
      <Shell />
    </ShellProvider>
  );
}

function Shell() {
  const { sidebarCollapsed } = useShell();
  useShellShortcuts();
  return (
    <div className='flex h-screen flex-col bg-background'>
      {!isMac && <TitleBarWin />}
      <div className='flex min-h-0 flex-1'>
        <Sidebar />
        <main
          className={cn(
            'mr-2 mb-2 flex min-w-0 flex-1 flex-col overflow-hidden rounded-[14px] bg-inset ring-1 ring-white/6',
            isMac && 'mt-2',
            sidebarCollapsed && 'ml-2'
          )}
        >
          {isMac && sidebarCollapsed && <CollapsedToolbarMac />}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
