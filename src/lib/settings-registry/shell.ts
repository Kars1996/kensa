import { COMMAND_COPY, COPY } from '@/constants';

import { toggle, choice, text, action } from './helpers';
import type { SettingEntry } from './types';

const cmd = COMMAND_COPY.settings;
const look = COPY.settings.appearance;
const shell = COPY.settings.shell;

/** Settings of the shell: size, density, motion, fonts, dates, startup, window and your data. */
const shellEntries: SettingEntry[] = [
  choice(
    'uiScale',
    [90, 95, 100, 105, 110, 115, 120, 125].map((value) => ({
      value,
      label: look.scaleValue(value)
    })),
    {
      id: 'ui-scale',
      title: look.scale,
      hint: look.scaleHint,
      keywords: ['zoom', 'size', 'bigger', 'smaller', 'scale', 'magnify', 'text size', 'dpi'],
      page: 'appearance'
    }
  ),
  choice(
    'density',
    (['comfortable', 'compact'] as const).map((value) => ({
      value,
      label: look.densities[value]
    })),
    {
      id: 'density',
      title: look.density,
      hint: look.densityHint,
      keywords: ['compact', 'rows', 'spacing', 'padding', 'tight', 'dense', 'table'],
      page: 'appearance'
    }
  ),
  choice(
    'reduceMotion',
    (['system', 'on', 'off'] as const).map((value) => ({ value, label: look.motions[value] })),
    {
      id: 'reduce-motion',
      title: look.motion,
      hint: look.motionHint,
      keywords: ['animation', 'animations', 'motion', 'transition', 'accessibility', 'calm'],
      page: 'appearance'
    }
  ),
  choice(
    'uiFont',
    (['geist', 'system'] as const).map((value) => ({ value, label: look.uiFonts[value] })),
    {
      id: 'ui-font',
      title: look.uiFont,
      hint: look.uiFontHint,
      keywords: ['font', 'typeface', 'geist', 'system font', 'text'],
      page: 'appearance'
    }
  ),
  text('monoFont', {
    id: 'mono-font',
    title: look.monoFont,
    hint: look.monoFontHint,
    keywords: ['font', 'monospace', 'code', 'diff', 'typeface', 'jetbrains', 'fira', 'consolas'],
    page: 'appearance'
  }),
  choice(
    'dateFormat',
    (['relative', 'absolute', 'both'] as const).map((value) => ({
      value,
      label: look.dateFormats[value]
    })),
    {
      id: 'date-format',
      title: look.dateFormat,
      hint: look.dateFormatHint,
      keywords: ['date', 'age', 'ago', 'time', 'relative', 'absolute', 'timestamp'],
      page: 'appearance'
    }
  ),
  choice(
    'timeFormat',
    (['auto', '12', '24'] as const).map((value) => ({ value, label: look.timeFormats[value] })),
    {
      id: 'time-format',
      title: look.timeFormat,
      hint: look.timeFormatHint,
      keywords: ['12 hour', '24 hour', 'clock', 'am pm', 'time'],
      page: 'appearance'
    }
  ),
  toggle('spellcheck', {
    id: 'spellcheck',
    title: look.spellcheck,
    hint: look.spellcheckHint,
    keywords: ['spelling', 'spell check', 'typo', 'editor', 'comment', 'underline'],
    page: 'appearance'
  }),
  choice(
    'startPage',
    (['inbox', 'issues', 'last'] as const).map((value) => ({
      value,
      label: shell.startPages[value]
    })),
    {
      id: 'start-page',
      title: shell.startPage,
      hint: shell.startPageHint,
      keywords: ['home', 'startup', 'open on', 'launch', 'landing', 'inbox', 'issues', 'last page'],
      page: 'general'
    }
  ),
  toggle('commandLearning', {
    id: 'command-learning',
    title: shell.commandLearning,
    hint: shell.commandLearningHint,
    keywords: ['command menu', 'recents', 'learn', 'ranking', 'privacy', 'history', 'frequent'],
    page: 'general'
  }),
  action({
    id: 'command-reset',
    title: shell.commandReset,
    hint: shell.commandResetHint,
    keywords: ['command menu', 'forget', 'clear', 'history', 'recents', 'ranking'],
    page: 'general'
  }),
  action(
    {
      id: 'command-priority-groups',
      title: cmd.groupsTitle,
      hint: cmd.groupsHint,
      keywords: [
        'command menu',
        'priority',
        'order',
        'groups',
        'rank',
        'go to',
        'actions',
        'highest'
      ],
      page: 'general'
    },
    'commandPriority'
  ),
  action(
    {
      id: 'command-priority-items',
      title: cmd.itemsTitle,
      hint: cmd.groupHint,
      keywords: ['command menu', ...cmd.itemsKeywords],
      page: 'general'
    },
    'commandPriority'
  ),
  action(
    {
      id: 'command-priority-reset',
      title: cmd.resetTitle,
      hint: cmd.resetHint,
      keywords: ['command menu', 'priority', 'defaults', 'restore', 'order'],
      page: 'general'
    },
    'commandPriority'
  ),
  toggle('tabs', {
    id: 'tabs',
    title: shell.tabs,
    hint: shell.tabsHint,
    keywords: ['tab strip', 'tabs', 'browser', 'open requests', 'search icon', 'pin'],
    page: 'general'
  }),
  toggle('sidebarStartsCollapsed', {
    id: 'sidebar-collapsed',
    title: shell.sidebarCollapsed,
    hint: shell.sidebarCollapsedHint,
    keywords: ['sidebar', 'hide', 'collapse', 'startup', 'panel'],
    page: 'general'
  }),
  toggle('sidebarPeek', {
    id: 'sidebar-peek',
    title: shell.sidebarPeek,
    hint: shell.sidebarPeekHint,
    keywords: ['sidebar', 'hover', 'peek', 'edge', 'overlay', 'hidden', 'slide', 'reveal'],
    page: 'general'
  }),
  toggle('alwaysOnTop', {
    id: 'always-on-top',
    title: shell.alwaysOnTop,
    hint: shell.alwaysOnTopHint,
    keywords: ['pin', 'float', 'topmost', 'window', 'above'],
    page: 'general'
  }),
  toggle('confirmDestructive', {
    id: 'confirm-destructive',
    title: shell.confirmDestructive,
    hint: shell.confirmDestructiveHint,
    keywords: [
      'confirm',
      'ask',
      'discard',
      'delete',
      'warning',
      'dialog',
      'are you sure',
      'safety'
    ],
    page: 'general'
  }),
  action({
    id: 'export-settings',
    title: shell.export,
    hint: shell.exportHint,
    keywords: ['backup', 'save', 'json', 'download', 'settings file'],
    page: 'general'
  }),
  action({
    id: 'import-settings',
    title: shell.import,
    hint: shell.importHint,
    keywords: ['restore', 'load', 'json', 'settings file', 'migrate'],
    page: 'general'
  }),
  action({
    id: 'reset-settings',
    title: shell.reset,
    hint: shell.resetHint,
    keywords: ['defaults', 'restore', 'clear', 'factory', 'start over'],
    page: 'general'
  })
];

export const SHELL_ENTRIES: SettingEntry[] = [
  // Shell and appearance
  ...shellEntries
];
