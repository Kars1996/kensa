import { useEffect } from 'react';

import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';

const WIDTH = 1120;
const HEIGHT = 760;

/**
 * First run is a small window that cannot be maximised or resized. When it ends the window goes
 * back to what it was: resizable, maximisable, and the size it had before.
 */
export function useOnboardingWindow(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let restore: (() => void) | undefined;
    let ended = false;
    try {
      const appWindow = getCurrentWindow();
      void (async () => {
        const scale = await appWindow.scaleFactor();
        const size = (await appWindow.innerSize()).toLogical(scale);
        const wasMaximised = await appWindow.isMaximized();
        if (wasMaximised) await appWindow.unmaximize();
        await appWindow.setMinSize(new LogicalSize(WIDTH, HEIGHT));
        await appWindow.setMaxSize(new LogicalSize(WIDTH, HEIGHT));
        await appWindow.setMaximizable(false);
        await appWindow.setResizable(false);
        await appWindow.setSize(new LogicalSize(WIDTH, HEIGHT));
        await appWindow.center();
        restore = () => {
          void (async () => {
            await appWindow.setMaxSize(null);
            await appWindow.setMinSize(new LogicalSize(960, 600));
            await appWindow.setResizable(true);
            await appWindow.setMaximizable(true);
            await appWindow.setSize(
              new LogicalSize(Math.max(size.width, 1200), Math.max(size.height, 780))
            );
            await appWindow.center();
            if (wasMaximised) await appWindow.maximize();
          })();
        };
        if (ended) restore();
      })().catch(() => undefined);
    } catch {
      /* not inside the desktop app */
    }
    return () => {
      ended = true;
      restore?.();
    };
  }, [active]);
}
