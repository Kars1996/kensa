import { clamp } from '@/lib/utils';

import { SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH } from '@/constants';

/** Keep a sidebar width inside the allowed range. */
export function clampSidebarWidth(width: number) {
  return clamp(Math.round(width), SIDEBAR_MIN_WIDTH, SIDEBAR_MAX_WIDTH);
}
