import { SIDEBAR_WIDTH } from '@/constants';

/** Every saved setting with its default. The value is stored as JSON. */
export const SETTING_DEFAULTS = {
  sidebarWidth: SIDEBAR_WIDTH,
  localReposOpen: true,
  repoListWidth: 320,
  diffStyle: 'unified' as 'unified' | 'split',
  inboxLayout: 'table' as 'table' | 'split',
  notifyReviewRequests: true,
  notifyReReviews: true,
  notifyReplies: true,
  notifyApprovals: true
};

export type SettingKey = keyof typeof SETTING_DEFAULTS;
