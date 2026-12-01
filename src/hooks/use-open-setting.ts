import { useCallback, useMemo } from 'react';

import { useNavigate, useRouter } from '@tanstack/react-router';

import {
  anchorOf,
  SETTING_ENTRIES,
  SETTINGS_PAGE_BY_ID,
  SETTINGS_PAGES,
  type SettingEntry,
  type SettingsPageInfo
} from '@/lib/settings-registry';
import { revealSetting } from '@/lib/settings-reveal';

/** The settings pages this build has. The privacy page, for one, comes from its own change. */
export function useSettingsPages(): SettingsPageInfo[] {
  const router = useRouter();
  return useMemo(() => {
    const known = router.routesByPath as unknown as Record<string, unknown>;
    return SETTINGS_PAGES.filter((page) => page.path in known);
  }, [router]);
}

/** Every registry entry whose page exists. */
export function useSettingEntries(): SettingEntry[] {
  const pages = useSettingsPages();
  return useMemo(() => {
    const ids = new Set(pages.map((page) => page.id));
    return SETTING_ENTRIES.filter((entry) => ids.has(entry.page));
  }, [pages]);
}

/** Go to a settings page. A setting with an anchor scrolls to its row and lights it up. */
export function useOpenSettingsPage() {
  const navigate = useNavigate();
  const router = useRouter();
  return useCallback(
    (page: SettingsPageInfo, anchor?: string) => {
      const here = router.state.location;
      if (here.pathname === page.path && anchor && here.hash === anchor) {
        revealSetting(anchor);
        return;
      }
      // The privacy page is not in every build, so its path is not in the typed route list.
      void navigate({ to: page.path, hash: anchor } as never);
    },
    [navigate, router]
  );
}

export function useOpenSetting() {
  const open = useOpenSettingsPage();
  return useCallback(
    (entry: SettingEntry) => {
      const page = SETTINGS_PAGE_BY_ID.get(entry.page);
      if (page) open(page, anchorOf(entry));
    },
    [open]
  );
}
