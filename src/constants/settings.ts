import type { BadgeStyle, Visibility } from '@/lib/sidebar-items';

import { SIDEBAR_WIDTH } from '@/constants';
import {
  DEFAULT_FILE_CATEGORIES,
  DEFAULT_FLAG_RULES,
  type FileCategory,
  type FlagRule
} from '@/constants/flags';

/** Every saved setting with its default. The value is stored as JSON. */
export const SETTING_DEFAULTS = {
  sidebarWidth: SIDEBAR_WIDTH,
  localReposOpen: true,
  repoListWidth: 320,
  diffStyle: 'unified' as 'unified' | 'split',
  notifyReviewRequests: true,
  notifyReReviews: true,
  notifyReplies: true,
  notifyApprovals: true,
  cloneDirectory: '',
  autoUpdate: true,
  skippedVersion: '',
  sidebarVisibility: {} as Record<string, Visibility>,
  sidebarOrder: [] as string[],
  sidebarBadge: 'count' as BadgeStyle,
  unread: [] as string[],
  theme: 'system' as 'system' | 'dark' | 'light',
  onboardingCompletedAt: null as number | null,
  editor: 'code' as 'code' | 'cursor' | 'zed' | 'custom',
  editorCommand: '',
  diffWrap: false,
  diffThemeDark: 'pierre-dark',
  diffThemeLight: 'pierre-light',
  diffThemeBackground: 'app' as 'app' | 'theme',
  closeToTray: false,
  startMinimized: false,
  pausedUntil: 0,
  hiddenFiles: {} as Record<string, string[]>,
  filesPanelWidth: 300,
  filesPanelOpen: true,
  fileListView: 'flat' as 'flat' | 'tree',
  viewedFiles: {} as Record<string, Record<string, string>>,
  snoozed: {} as Record<string, number>,
  flagRules: DEFAULT_FLAG_RULES as FlagRule[],
  fileCategories: DEFAULT_FILE_CATEGORIES as FileCategory[]
};

export type SettingKey = keyof typeof SETTING_DEFAULTS;
