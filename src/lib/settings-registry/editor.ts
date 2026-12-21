import { COPY, WORK_COPY } from '@/constants';

import { toggle, toggleIn, choice, text, action } from './helpers';
import type { SettingEntry } from './types';

const work = WORK_COPY.settings;
const agentPrompt = WORK_COPY.agentPrompt.settings;
const editor = COPY.settings.editor;

export const EDITOR_ENTRIES: SettingEntry[] = [
  // Editor and local repos
  choice(
    'editor',
    (['zed', 'code', 'cursor', 'custom'] as const).map((value) => ({
      value,
      label: value === 'custom' ? editor.custom : COPY.editorOpen.names[value]
    })),
    {
      id: 'editor-choice',
      title: editor.openIn,
      hint: editor.openInHint,
      keywords: ['vscode', 'visual studio code', 'cursor', 'zed', 'ide', 'open file'],
      page: 'editor'
    }
  ),
  text('editorCommand', {
    id: 'editor-command',
    title: editor.command,
    hint: editor.commandHint,
    keywords: ['custom editor', 'command line', 'subl', 'vim', 'path', 'line'],
    page: 'editor'
  }),
  toggle('editorOpenAtLine', {
    id: 'editor-at-line',
    title: editor.atLine,
    hint: editor.atLineHint,
    keywords: ['jump', 'line number', 'open file'],
    page: 'editor'
  }),
  text('cloneDirectory', {
    id: 'clone-folder',
    title: editor.cloneFolder,
    hint: editor.cloneFolderHint,
    keywords: ['directory', 'path', 'download', 'repos', 'projects', 'folder'],
    page: 'editor'
  }),
  choice(
    'checkoutMethod',
    [
      { value: 'switch', label: editor.switchBranch },
      { value: 'worktree', label: editor.newWorktree }
    ],
    {
      id: 'checkout-method',
      title: editor.checkoutWith,
      hint: editor.worktreeHint,
      keywords: ['checkout', 'branch', 'worktree', 'switch', 'git'],
      page: 'editor'
    }
  ),
  text('worktreeFolder', {
    id: 'worktree-folder',
    title: editor.worktreeFolder,
    hint: editor.worktreeFolderHint,
    keywords: ['directory', 'path', 'branch', 'folder'],
    page: 'editor'
  }),
  text('workBranchTemplate', {
    id: 'work-branch-template',
    title: work.template,
    hint: work.templateHint,
    keywords: ['branch name', 'naming', 'slug', 'issue', 'work on this', 'template'],
    page: 'editor'
  }),
  choice(
    'workDirty',
    (['ask', 'stash', 'worktree'] as const).map((value) => ({
      value,
      label: work.dirtyOptions[value]
    })),
    {
      id: 'work-dirty',
      title: work.dirty,
      hint: work.dirtyHint,
      keywords: ['stash', 'uncommitted', 'changes', 'switch', 'git', 'dirty', 'work on this'],
      page: 'editor'
    }
  ),
  toggle('workOpenEditor', {
    id: 'work-open-editor',
    title: work.openEditor,
    hint: work.openEditorHint,
    keywords: ['editor', 'open', 'work on this', 'checkout'],
    page: 'editor'
  }),
  choice(
    'workIssueStart',
    (['off', 'ask', 'auto'] as const).map((value) => ({
      value,
      label: work.issueStartOptions[value]
    })),
    {
      id: 'work-issue-start',
      title: work.issueStart,
      hint: work.issueStartHint,
      keywords: ['in progress', 'assign', 'work item', 'issue', 'state', 'work on this'],
      page: 'editor'
    }
  ),
  ...(Object.keys(work.sections) as Array<keyof typeof work.sections>).map((section) =>
    toggleIn('handoverSections', section, true, {
      id: `handover-section-${section}`,
      title: `${work.handoverSections}: ${work.sections[section]}`,
      hint: work.handoverSectionsHint,
      keywords: ['handover', 'note', 'summary', 'export', section],
      page: 'editor'
    })
  ),
  text('agentPromptHeader', {
    id: 'agent-prompt-header',
    title: agentPrompt.header,
    hint: agentPrompt.headerHint,
    keywords: ['prompt', 'agent', 'claude', 'codex', 'copy', 'comments', 'header', 'ai'],
    page: 'editor'
  }),
  text('agentPromptFooter', {
    id: 'agent-prompt-footer',
    title: agentPrompt.footer,
    hint: agentPrompt.footerHint,
    keywords: ['prompt', 'agent', 'claude', 'codex', 'copy', 'comments', 'footer', 'instructions'],
    page: 'editor'
  }),
  toggle('agentPromptResolved', {
    id: 'agent-prompt-resolved',
    title: agentPrompt.resolved,
    hint: agentPrompt.resolvedHint,
    keywords: ['prompt', 'agent', 'claude', 'codex', 'copy', 'comments', 'resolved', 'threads'],
    page: 'editor'
  }),
  toggle('agentPromptDrafts', {
    id: 'agent-prompt-drafts',
    title: agentPrompt.drafts,
    hint: agentPrompt.draftsHint,
    keywords: ['prompt', 'agent', 'claude', 'codex', 'copy', 'comments', 'drafts', 'pending'],
    page: 'editor'
  }),
  choice(
    'gitPanelWhen',
    [
      { value: 'hooks', label: COPY.gitChecks.settings.whenHooks },
      { value: 'always', label: COPY.gitChecks.settings.whenAlways }
    ],
    {
      id: 'git-panel-when',
      title: COPY.gitChecks.settings.panelWhen,
      hint: COPY.gitChecks.settings.panelWhenHint,
      keywords: ['push', 'pull', 'panel', 'drawer', 'hooks', 'checks', 'output', 'pre-commit'],
      page: 'editor'
    }
  ),
  choice(
    'gitPushSound',
    [
      { value: 'off', label: COPY.gitChecks.settings.soundOff },
      { value: 'checks', label: COPY.gitChecks.settings.soundChecks },
      { value: 'always', label: COPY.gitChecks.settings.soundAlways }
    ],
    {
      id: 'git-push-sound',
      title: COPY.gitChecks.settings.pushSound,
      hint: COPY.gitChecks.settings.pushSoundHint,
      keywords: ['sound', 'chime', 'push', 'hooks', 'checks', 'pre-push', 'audio'],
      page: 'editor'
    }
  ),
  action(
    {
      id: 'repo-links',
      title: editor.repos,
      hint: editor.reposHint,
      keywords: ['local repos', 'clone', 'locate', 'link', 'remote', 'folder'],
      page: 'editor'
    },
    'projectRepoLinks'
  )
];
