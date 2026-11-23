import React from 'react';
import ReactDOM from 'react-dom/client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';

import { TooltipProvider } from '@/components/ui/tooltip';
import { trackHistory } from '@/lib/history-nav';
import { listenIpcEvents } from '@/lib/ipc-events';
import { listenTray } from '@/lib/tray';

import { routeTree } from './routeTree.gen';

import './styles/globals.css';

// Data comes from the Rust core and its own cache, so keep it fresh for a while and keep it long.
// Volatile git state overrides this per query. Updates from a user action invalidate by key.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 24 * 60 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: false
    }
  }
});
const router = createRouter({
  routeTree,
  context: { queryClient },
  // Load a page's data when the pointer is over its link, so the click feels instant.
  defaultPreload: 'intent'
});

trackHistory(router.history);
listenIpcEvents(queryClient);
listenTray(queryClient);

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>
  </React.StrictMode>
);
