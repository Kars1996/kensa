import type { QueryClient } from '@tanstack/react-query';
import { listen } from '@tauri-apps/api/event';

import { commands } from '@/lib/ipc';
import { mrKeyOf } from '@/lib/keys';
import { read, write } from '@/lib/notify';
import { inboxQuery, settingsQuery } from '@/lib/queries';
import { nextMorning } from '@/lib/snooze';

const HOUR_MS = 60 * 60 * 1000;

/** Tell the core whether closing the window should hide it to the tray. */
export function syncCloseToTray(enabled: boolean) {
  void commands.setCloseToTray(enabled);
}

/** The tray menu's two quiet actions. The core sends them as events, and the settings live here. */
export function listenTray(queryClient: QueryClient) {
  void listen('tray-snooze-all', () => {
    const rows = queryClient.getQueryData(inboxQuery.queryKey) ?? [];
    const until = nextMorning(read(queryClient, 'snoozeHour'));
    const snoozed = { ...read(queryClient, 'snoozed') };
    for (const row of rows) {
      if (row.reason === 'review' || row.reason === 'assigned') snoozed[mrKeyOf(row)] = until;
    }
    write(queryClient, 'snoozed', snoozed);
  });
  void listen('tray-pause', () => {
    write(queryClient, 'pausedUntil', Date.now() + HOUR_MS);
  });
  // Load the saved choice as soon as settings are in.
  void queryClient.ensureQueryData(settingsQuery).then(() => {
    syncCloseToTray(read(queryClient, 'closeToTray'));
  });
}
