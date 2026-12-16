import { CONFLICT_COPY, PR_COPY } from '@/constants';

import { toggle, choice, text, action } from './helpers';
import type { SettingEntry } from './types';

const pr = PR_COPY.settings;

export const PULL_REQUEST_ENTRIES: SettingEntry[] = [
  // Pull requests
  choice(
    'prTargetStrategy',
    (['default', 'last'] as const).map((value) => ({ value, label: pr.targetOptions[value] })),
    {
      id: 'pr-target',
      title: pr.target,
      hint: pr.targetHint,
      keywords: [
        'branch',
        'base',
        'main',
        'default branch',
        'last used',
        'pull request',
        'merge request'
      ],
      page: 'pullRequests'
    }
  ),
  choice(
    'prTitleFrom',
    (['commit', 'branch', 'workItem'] as const).map((value) => ({
      value,
      label: pr.titleOptions[value]
    })),
    {
      id: 'pr-title-from',
      title: pr.titleFrom,
      hint: pr.titleFromHint,
      keywords: ['title', 'commit', 'branch name', 'work item', 'prefill', 'autofill'],
      page: 'pullRequests'
    }
  ),
  toggle('prUseTemplate', {
    id: 'pr-template',
    title: pr.template,
    hint: pr.templateHint,
    keywords: ['template', 'pull_request_template', 'description', 'checklist'],
    page: 'pullRequests'
  }),
  toggle('prDraftDefault', {
    id: 'pr-draft',
    title: pr.draft,
    hint: pr.draftHint,
    keywords: ['draft', 'wip', 'work in progress', 'pull request', 'merge request'],
    page: 'pullRequests'
  }),
  toggle('prDeleteSource', {
    id: 'pr-delete-source',
    title: pr.deleteSource,
    hint: pr.deleteSourceHint,
    keywords: ['delete branch', 'remove source branch', 'merge', 'cleanup'],
    page: 'pullRequests'
  }),
  toggle('prSquash', {
    id: 'pr-squash',
    title: pr.squash,
    hint: pr.squashHint,
    keywords: ['squash', 'merge', 'commits', 'one commit'],
    page: 'pullRequests'
  }),
  choice(
    'uploadNames',
    (['off', 'generic', 'all'] as const).map((value) => ({
      value,
      label: pr.uploadNamesOptions[value]
    })),
    {
      id: 'upload-names',
      title: pr.uploadNames,
      hint: pr.uploadNamesHint,
      keywords: ['upload', 'image.png', 'screenshot', 'paste', 'file name', 'random', 'rename'],
      page: 'pullRequests'
    }
  ),
  choice(
    'mergeMessageBody',
    (['description', 'commits', 'none'] as const).map((value) => ({
      value,
      label: pr.mergeBodyOptions[value]
    })),
    {
      id: 'merge-message-body',
      title: pr.mergeBody,
      hint: pr.mergeBodyHint,
      keywords: ['squash', 'commit message', 'merge', 'description', 'commit list', 'body'],
      page: 'pullRequests'
    }
  ),
  action(
    {
      id: 'pr-reviewers',
      title: pr.reviewers,
      hint: pr.reviewersHint,
      keywords: ['reviewers', 'people', 'default reviewers', 'team', 'project'],
      page: 'pullRequests'
    },
    'prDefaultReviewers'
  ),
  toggle('prAutoAssign', {
    id: 'pr-auto-assign',
    title: pr.autoAssign,
    hint: pr.autoAssignHint,
    keywords: ['assignee', 'assign me', 'myself', 'owner'],
    page: 'pullRequests'
  }),
  toggle('prLinkWorkItems', {
    id: 'pr-link-work',
    title: pr.linkWorkItems,
    hint: pr.linkWorkItemsHint,
    keywords: ['work item', 'azure boards', 'link', 'branch name', 'ticket', 'issue'],
    page: 'pullRequests'
  }),
  choice(
    'prOpenIn',
    (['kensa', 'browser'] as const).map((value) => ({ value, label: pr.openOptions[value] })),
    {
      id: 'pr-open-in',
      title: pr.openIn,
      hint: pr.openInHint,
      keywords: ['after create', 'open', 'browser', 'kensa', 'navigate'],
      page: 'pullRequests'
    }
  ),
  choice(
    'conflictStrategy',
    (['merge', 'rebase'] as const).map((value) => ({
      value,
      label: CONFLICT_COPY.settings.strategyOptions[value]
    })),
    {
      id: 'conflict-strategy',
      title: CONFLICT_COPY.settings.strategy,
      hint: CONFLICT_COPY.settings.strategyHint,
      keywords: ['conflict', 'merge', 'rebase', 'linear history', 'resolve'],
      page: 'pullRequests'
    }
  ),
  toggle('conflictPush', {
    id: 'conflict-push',
    title: CONFLICT_COPY.settings.push,
    hint: CONFLICT_COPY.settings.pushHint,
    keywords: ['conflict', 'merge commit', 'push', 'resolve'],
    page: 'pullRequests'
  }),
  toggle('conflictDiff3', {
    id: 'conflict-diff3',
    title: CONFLICT_COPY.settings.diff3,
    hint: CONFLICT_COPY.settings.diff3Hint,
    keywords: ['conflict', 'diff3', 'ancestor', 'base', 'conflict style'],
    page: 'pullRequests'
  }),
  toggle('conflictAutoOpen', {
    id: 'conflict-auto-open',
    title: CONFLICT_COPY.settings.autoOpen,
    hint: CONFLICT_COPY.settings.autoOpenHint,
    keywords: ['conflict', 'tab', 'automatic', 'open'],
    page: 'pullRequests'
  }),
  toggle('prAutoDescription', {
    id: 'pr-ai-auto',
    title: pr.aiAuto,
    hint: pr.aiAutoHint,
    keywords: ['ai', 'automatic', 'draft', 'description', 'tokens', 'cost'],
    page: 'pullRequests'
  }),
  choice(
    'prAiStyle',
    (['concise', 'detailed', 'template'] as const).map((value) => ({
      value,
      label: pr.aiStyleOptions[value]
    })),
    {
      id: 'pr-ai-style',
      title: pr.aiStyle,
      hint: pr.aiStyleHint,
      keywords: ['ai', 'concise', 'detailed', 'template only', 'description', 'length'],
      page: 'pullRequests'
    }
  ),
  text('prAiLanguage', {
    id: 'pr-ai-language',
    title: pr.aiLanguage,
    hint: pr.aiLanguageHint,
    keywords: ['ai', 'language', 'english', 'translate', 'description'],
    page: 'pullRequests'
  }),
  toggle('prAiTestPlan', {
    id: 'pr-ai-test-plan',
    title: pr.aiTestPlan,
    hint: pr.aiTestPlanHint,
    keywords: ['ai', 'test plan', 'tests', 'description'],
    page: 'pullRequests'
  }),
  toggle('prAiNoFileList', {
    id: 'pr-ai-no-files',
    title: pr.aiNoFiles,
    hint: pr.aiNoFilesHint,
    keywords: ['ai', 'file list', 'paths', 'description'],
    page: 'pullRequests'
  })
];
