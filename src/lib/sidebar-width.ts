import { SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from '@/constants';

/** Keep a sidebar width inside the allowed range. */
export function clampSidebarWidth(width: number) {
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(width)));
}
