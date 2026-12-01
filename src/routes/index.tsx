import { createFileRoute, redirect } from '@tanstack/react-router';

import { settingsQuery } from '@/lib/queries';
import { LAST_PAGE_KEY, startTarget } from '@/lib/start-page';

import { SETTING_DEFAULTS } from '@/constants/settings';

export const Route = createFileRoute('/')({
  // Open on the page the Start page setting names.
  beforeLoad: async ({ context }) => {
    const settings = await context.queryClient.ensureQueryData(settingsQuery);
    const raw = settings.startPage;
    const page = raw === undefined ? SETTING_DEFAULTS.startPage : JSON.parse(raw);
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_PAGE_KEY);
    } catch {
      /* Local storage can be blocked. */
    }
    throw redirect({ href: startTarget(page, last) });
  }
});
