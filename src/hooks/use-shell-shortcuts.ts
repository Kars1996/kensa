import { useRouter } from '@tanstack/react-router';
import { useHotkeys } from 'react-hotkeys-hook';

import { useShell } from '@/lib/shell-context';

import { SHORTCUTS } from '@/constants';

export function useShellShortcuts() {
  const router = useRouter();
  const { toggleSidebar, toggleDevToolbar, setCommandMenuOpen } = useShell();
  useHotkeys(SHORTCUTS.toggleSidebar.keys, toggleSidebar, { preventDefault: true });
  useHotkeys(SHORTCUTS.back.keys, () => router.history.back(), { preventDefault: true });
  useHotkeys(SHORTCUTS.forward.keys, () => router.history.forward(), { preventDefault: true });
  useHotkeys(SHORTCUTS.commandMenu.keys, () => setCommandMenuOpen(true), { preventDefault: true });
  useHotkeys(SHORTCUTS.devToolbar.keys, toggleDevToolbar, {
    preventDefault: true,
    enabled: import.meta.env.DEV
  });
}
