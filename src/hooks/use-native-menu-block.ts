import { useEffect } from 'react';

import { isPrintKey } from '@/lib/shortcuts';

// Right-click stays for the places that need it: our own menus, and anything you type in.
const KEEPS_NATIVE =
  '[data-slot="context-menu-trigger"], [data-slot="context-menu-content"], input, textarea, [contenteditable="true"], [data-native-menu]';

/** Turn off the browser's menu everywhere except our own menus and text fields. */
export function useNativeMenuBlock() {
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest(KEEPS_NATIVE)) return;
      // In a debug build, Ctrl with right-click still opens the inspector.
      if (import.meta.env.DEV && event.ctrlKey) return;
      event.preventDefault();
    };
    // Ctrl, Shift or Cmd with a click, or a middle click, would open a link in a new window.
    const onClick = (event: MouseEvent) => {
      if (!(event.ctrlKey || event.metaKey || event.shiftKey)) return;
      if (event.target instanceof Element && event.target.closest('a[href]'))
        event.preventDefault();
    };
    const onAuxClick = (event: MouseEvent) => {
      if (
        event.button === 1 &&
        event.target instanceof Element &&
        event.target.closest('a[href]')
      ) {
        event.preventDefault();
      }
    };
    // The web view prints on Ctrl or Cmd with P. Kensa never prints, and that key pushes instead.
    // This listener runs first (capture) and only cancels the print. Other listeners still run.
    const onKeyDown = (event: KeyboardEvent) => {
      if (isPrintKey(event)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onAuxClick, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('auxclick', onAuxClick, true);
    };
  }, []);
}
