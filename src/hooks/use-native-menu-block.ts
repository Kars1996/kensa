import { useEffect } from 'react';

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
    document.addEventListener('contextmenu', onContextMenu);
    return () => document.removeEventListener('contextmenu', onContextMenu);
  }, []);
}
