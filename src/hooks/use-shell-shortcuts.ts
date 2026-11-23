import { useRouter } from '@tanstack/react-router';
import { useHotkeys } from 'react-hotkeys-hook';

import { useHistoryNav } from '@/lib/history-nav';
import { useShell } from '@/lib/shell-context';
import { useShortcuts } from '@/lib/shortcuts';

export function useShellShortcuts() {
  const router = useRouter();
  const { canBack, canForward } = useHistoryNav();
  const { toggleSidebar, toggleDevToolbar, setCommandMenuOpen } = useShell();
  const { keys } = useShortcuts();
  useHotkeys(keys('toggleSidebar'), toggleSidebar, { preventDefault: true });
  useHotkeys(keys('back'), () => canBack && router.history.back(), {
    preventDefault: true
  });
  useHotkeys(keys('forward'), () => canForward && router.history.forward(), {
    preventDefault: true
  });
  useHotkeys(keys('commandMenu'), () => setCommandMenuOpen(true), { preventDefault: true });
  useHotkeys(keys('devToolbar'), toggleDevToolbar, {
    preventDefault: true,
    enabled: import.meta.env.DEV
  });
}
