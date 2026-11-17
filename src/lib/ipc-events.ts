import type { QueryClient } from '@tanstack/react-query';
import { listen } from '@tauri-apps/api/event';

import { queryKeys } from './query-keys';

// The dev log can fire many times a second. Refresh the drawer at most four times a second.
const DEV_LOG_THROTTLE_MS = 250;

/** Turn core events into query invalidations. Call it once at start. */
export function listenIpcEvents(queryClient: QueryClient) {
  void listen<number>('repo:changed', (event) => {
    const repoId = event.payload;
    void queryClient.invalidateQueries({ queryKey: queryKeys.overview(repoId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.graph(repoId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.changesPatch(repoId, true) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.changesPatch(repoId, false) });
  });

  if (!import.meta.env.DEV) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  void listen('dev:log', () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      void queryClient.invalidateQueries({ queryKey: queryKeys.devLogs });
    }, DEV_LOG_THROTTLE_MS);
  });
}
