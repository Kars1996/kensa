import { useRouter } from '@tanstack/react-router';
import { useHotkeys } from 'react-hotkeys-hook';

import { useSetting } from '@/hooks/use-setting';
import { stepScale } from '@/lib/display';
import { useHistoryNav } from '@/lib/history-nav';
import { useShell } from '@/lib/shell-context';
import { useShortcuts } from '@/lib/shortcuts';

export function useShellShortcuts() {
  const router = useRouter();
  const { canBack, canForward } = useHistoryNav();
  const { toggleSidebar, toggleDevToolbar, setCommandMenuOpen, openSettingsSearch } = useShell();
  const { keys } = useShortcuts();
  const [scale, setScale] = useSetting('uiScale');
  useHotkeys(keys('toggleSidebar'), toggleSidebar, { preventDefault: true });
  useHotkeys(keys('back'), () => canBack && router.history.back(), {
    preventDefault: true
  });
  useHotkeys(keys('forward'), () => canForward && router.history.forward(), {
    preventDefault: true
  });
  useHotkeys(keys('commandMenu'), () => setCommandMenuOpen(true), { preventDefault: true });
  // The settings search works from a text field too, like the command menu key does.
  useHotkeys(keys('settingsSearch'), openSettingsSearch, {
    preventDefault: true,
    enableOnFormTags: true
  });
  // A keyboard that needs Shift for "=" sends "+", so the shifted key zooms in as well.
  useHotkeys([keys('zoomIn'), 'mod+shift+equal'], () => setScale(stepScale(scale, 1)), {
    preventDefault: true,
    enableOnFormTags: true
  });
  useHotkeys(keys('zoomOut'), () => setScale(stepScale(scale, -1)), {
    preventDefault: true,
    enableOnFormTags: true
  });
  useHotkeys(keys('zoomReset'), () => setScale(stepScale(scale, 0)), {
    preventDefault: true,
    enableOnFormTags: true
  });
  useHotkeys(keys('devToolbar'), toggleDevToolbar, {
    preventDefault: true,
    enabled: import.meta.env.DEV
  });
}
