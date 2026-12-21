import { useEffect } from 'react';

import { useNavigate } from '@tanstack/react-router';
import { onAction } from '@tauri-apps/plugin-notification';

import { commands } from '@/lib/ipc';
import { notificationTarget } from '@/lib/notification-target';

/** A click on a system notification brings Kensa forward and opens the request it is about. */
export function useNotificationOpen() {
  const navigate = useNavigate();
  useEffect(() => {
    let stopped = false;
    let stop: (() => void) | undefined;
    onAction((event) => {
      if (event.actionId !== 'tap') return;
      void commands.showMainWindow();
      const target = notificationTarget(event.notification?.extra);
      if (!target) return;
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(target.instanceId),
          project: String(target.projectId),
          iid: String(target.iid)
        }
      });
    })
      .then((listener) => {
        if (stopped) void listener.unregister();
        else stop = () => void listener.unregister();
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
      stop?.();
    };
  }, [navigate]);
}
