import { COPY } from '@/constants';

import { toggle, choice, action } from './helpers';
import type { SettingEntry } from './types';

const issuesCopy = COPY.settings.issues;

export const ISSUE_ENTRIES: SettingEntry[] = [
  // Issues
  toggle('issuesConfirmDelete', {
    id: 'issues-confirm-delete',
    title: issuesCopy.confirmDelete,
    hint: issuesCopy.confirmDeleteHint,
    keywords: ['delete', 'confirm', 'ask', 'recycle bin', 'work item', 'issue'],
    page: 'issues'
  }),
  choice(
    'issuesOpenAs',
    (['last', 'list', 'board', 'tree'] as const).map((value) => ({
      value,
      label: issuesCopy.openAsOptions[value]
    })),
    {
      id: 'issues-open-as',
      title: issuesCopy.openAs,
      hint: issuesCopy.openAsHint,
      keywords: ['issues', 'default view', 'list', 'board', 'tree', 'layout', 'start'],
      page: 'issues'
    }
  ),
  choice(
    'issuesOpenScope',
    (['last', 'assigned', 'sprint', 'recent', 'created', 'all'] as const).map((value) => ({
      value,
      label: issuesCopy.openScopeOptions[value]
    })),
    {
      id: 'issues-open-scope',
      title: issuesCopy.openScope,
      hint: issuesCopy.openScopeHint,
      keywords: ['issues', 'scope', 'assigned', 'sprint', 'recent', 'created', 'default'],
      page: 'issues'
    }
  ),
  choice(
    'issuesOpenClosed',
    (['last', 'show', 'hide'] as const).map((value) => ({
      value,
      label: issuesCopy.openClosedOptions[value]
    })),
    {
      id: 'issues-open-closed',
      title: issuesCopy.openClosed,
      hint: issuesCopy.openClosedHint,
      keywords: ['issues', 'closed', 'done', 'finished', 'canceled', 'show'],
      page: 'issues'
    }
  ),
  action({
    id: 'issues-pull-requests',
    title: issuesCopy.pullRequests,
    hint: issuesCopy.pullRequestsHint,
    keywords: ['issues', 'pull request', 'chip', 'display', 'linked'],
    page: 'issues'
  })
];
