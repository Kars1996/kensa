import { useEffect } from 'react';

import { useLocation } from '@tanstack/react-router';

import { isRememberable, LAST_PAGE_KEY } from '@/lib/start-page';

/** Keep the address of the page in view, so the Start page setting can open there next time. */
export function useRememberPage() {
  const href = useLocation({ select: (location) => location.href });
  useEffect(() => {
    if (!isRememberable(href)) return;
    try {
      localStorage.setItem(LAST_PAGE_KEY, href);
    } catch {
      /* The next start opens on the review requests. */
    }
  }, [href]);
}
