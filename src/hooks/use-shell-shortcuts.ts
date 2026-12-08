import { useRouter } from '@tanstack/react-router';
import { useHotkeys } from 'react-hotkeys-hook';

import { useSetting } from '@/hooks/use-setting';
import { useTabs } from '@/hooks/use-tabs';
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
  const tabs = useTabs();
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
  // Tab keys work only while the strip is on, and from a text field too, like a browser.
  const tabOptions = { preventDefault: true, enableOnFormTags: true, enabled: tabs.enabled };
  useHotkeys(keys('tabNext'), () => tabs.step(1), tabOptions);
  useHotkeys(keys('tabPrev'), () => tabs.step(-1), tabOptions);
  useHotkeys(keys('tabClose'), () => tabs.activeKey && tabs.close(tabs.activeKey), {
    ...tabOptions,
    enabled: tabs.enabled && tabs.activeKey !== null
  });
  // Number keys use the modifier of the chosen tab-go key, with 1 to 9 in place of its last key.
  const goPrefix = keys('tabGo').split('+').slice(0, -1).join('+');
  useHotkeys(
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map((number) => `${goPrefix}+${number}`),
    (event) => {
      const number = Number(event.key);
      if (number >= 1 && number <= 9) tabs.goTo(number);
    },
    tabOptions
  );
}
