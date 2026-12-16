import { PERSONAL_COPY } from '@/constants';

import { toggle, choice, action } from './helpers';
import type { SettingEntry } from './types';

/** The rows of the notes and todos page. */
function personalEntries(): SettingEntry[] {
  const copy = PERSONAL_COPY.settings;
  const words = ['notes', 'todo', 'todos', 'personal'];
  const page = 'notes' as const;
  return [
    toggle('personalOnRequests', {
      id: 'notes-on-requests',
      title: copy.showRequests,
      hint: copy.showRequestsHint,
      keywords: [...words, 'request', 'pull request', 'merge request', 'card'],
      page
    }),
    toggle('personalOnIssues', {
      id: 'notes-on-issues',
      title: copy.showIssues,
      hint: copy.showIssuesHint,
      keywords: [...words, 'issue', 'work item', 'card'],
      page
    }),
    toggle('personalOnBranches', {
      id: 'notes-on-branches',
      title: copy.showBranches,
      hint: copy.showBranchesHint,
      keywords: [...words, 'branch', 'local', 'strip'],
      page
    }),
    toggle('personalBadge', {
      id: 'notes-badge',
      title: copy.badge,
      hint: copy.badgeHint,
      keywords: [...words, 'count', 'badge', 'number'],
      page
    }),
    choice(
      'personalPlacement',
      (['side', 'below'] as const).map((value) => ({ value, label: copy.placements[value] })),
      {
        id: 'notes-placement',
        title: copy.placement,
        hint: copy.placementHint,
        keywords: [...words, 'place', 'position', 'column', 'layout'],
        page
      }
    ),
    choice(
      'personalDefaultScope',
      (['here', 'general'] as const).map((value) => ({ value, label: copy.defaultScopes[value] })),
      {
        id: 'notes-default-scope',
        title: copy.defaultScope,
        hint: copy.defaultScopeHint,
        keywords: [...words, 'new', 'add', 'general', 'where'],
        page
      }
    ),
    choice(
      'personalSort',
      (['manual', 'newest', 'oldest'] as const).map((value) => ({
        value,
        label: copy.sorts[value]
      })),
      {
        id: 'notes-sort',
        title: copy.sort,
        hint: copy.sortHint,
        keywords: [...words, 'order', 'sort', 'newest', 'oldest'],
        page
      }
    ),
    choice(
      'personalDoneMode',
      (['show', 'hide', 'afterDays'] as const).map((value) => ({
        value,
        label: copy.doneModes[value]
      })),
      {
        id: 'notes-done',
        title: copy.doneMode,
        hint: copy.doneModeHint,
        keywords: [...words, 'done', 'finished', 'completed', 'hide'],
        page
      }
    ),
    choice(
      'personalDoneDays',
      [1, 3, 7, 14, 30].map((value) => ({ value, label: copy.days(value) })),
      {
        id: 'notes-done-days',
        title: copy.doneDays,
        hint: copy.doneDaysHint,
        keywords: [...words, 'done', 'days', 'hide'],
        page
      }
    ),
    choice(
      'personalFormat',
      (['markdown', 'plain'] as const).map((value) => ({ value, label: copy.formats[value] })),
      {
        id: 'notes-format',
        title: copy.format,
        hint: copy.formatHint,
        keywords: [...words, 'markdown', 'plain text', 'format'],
        page
      }
    ),
    toggle('personalConfirmDelete', {
      id: 'notes-confirm-delete',
      title: copy.confirmDelete,
      hint: copy.confirmDeleteHint,
      keywords: [...words, 'delete', 'confirm', 'ask'],
      page
    }),
    toggle('personalRemind', {
      id: 'notes-remind',
      title: copy.remind,
      hint: copy.remindHint,
      keywords: [...words, 'remind', 'reminder', 'due', 'notification', 'alert'],
      page
    }),
    action({
      id: 'notes-export',
      title: copy.export,
      hint: copy.exportHint,
      keywords: [...words, 'export', 'backup', 'markdown', 'copy'],
      page
    })
  ];
}

export const PERSONAL_ENTRIES: SettingEntry[] = [
  // Notes and todos
  ...personalEntries()
];
