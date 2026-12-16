import { COMMAND_MENU_COPY } from './command-menu';
import { DEV_TOOLBAR_COPY } from './dev-toolbar';
import { GIT_CHECKS_COPY } from './git-checks';
import { INBOX_COPY } from './inbox';
import { ISSUES_ACTIONS_COPY } from './issues-actions';
import { ISSUES_DETAIL_COPY } from './issues-detail';
import { ISSUES_LIST_COPY } from './issues-list';
import { LOCAL_REPO_COPY } from './local-repo';
import { MERGE_REQUEST_COPY } from './merge-request';
import { ONBOARDING_COPY } from './onboarding';
import { REVIEW_COPY } from './review';
import { SETTINGS_AI_COPY } from './settings-ai';
import { SETTINGS_CONNECTIONS_COPY } from './settings-connections';
import { SETTINGS_PAGES_COPY } from './settings-pages';
import { SETTINGS_SHELL_COPY } from './settings-shell';
import { SHELL_COPY } from './shell';
import { VIEWERS_COPY } from './viewers';

export const COPY = {
  appName: 'Kensa',
  ...SHELL_COPY,
  ...DEV_TOOLBAR_COPY,
  ...INBOX_COPY,
  ...MERGE_REQUEST_COPY,
  ...REVIEW_COPY,
  ...VIEWERS_COPY,
  ...ONBOARDING_COPY,
  ...GIT_CHECKS_COPY,
  ...LOCAL_REPO_COPY,
  ...COMMAND_MENU_COPY,
  settings: {
    ...SETTINGS_SHELL_COPY,
    ...SETTINGS_AI_COPY,
    ...SETTINGS_PAGES_COPY,
    ...SETTINGS_CONNECTIONS_COPY
  },
  issues: {
    ...ISSUES_LIST_COPY,
    ...ISSUES_DETAIL_COPY,
    ...ISSUES_ACTIONS_COPY
  }
} as const;
