import type { IconType } from 'react-icons';
import {
  FaBell,
  FaCode,
  FaCodeBranch,
  FaCloudUploadAlt,
  FaCog,
  FaEyeSlash,
  FaFlag,
  FaKeyboard,
  FaListUl,
  FaRegStickyNote,
  FaMagic,
  FaPalette,
  FaPlug,
  FaTags,
  FaUser,
  FaColumns
} from 'react-icons/fa';

import {
  DEFAULT_VOICES,
  MATRIX_EVENTS,
  SOUND_DEFAULT_ON,
  SOUND_EVENTS,
  SOUND_VOICES
} from '@/lib/sound';

import {
  COMMAND_COPY,
  CONFLICT_COPY,
  COPY,
  LSP_COPY,
  PERSONAL_COPY,
  PR_COPY,
  S3_COPY,
  WORK_COPY
} from '@/constants';
import { DARK_DIFF_THEMES, LIGHT_DIFF_THEMES } from '@/constants/diff-themes';
import { SETTING_DEFAULTS, type SettingKey } from '@/constants/settings';

/**
 * The single list of every setting a person can change in Kensa. The settings search, the settings
 * landing page and the command menu all read it. A settings page marks a row with `settingId`
 * equal to the entry's `anchor` (or its `id`), so a search result can scroll to that row.
 */

type SettingValue<K extends SettingKey> = (typeof SETTING_DEFAULTS)[K];
type BooleanKey = {
  [K in SettingKey]: SettingValue<K> extends boolean ? K : never;
}[SettingKey];

export type SettingsPageId =
  | 'profile'
  | 'notifications'
  | 'keyboard'
  | 'diff'
  | 'flags'
  | 'categories'
  | 'ai'
  | 'pullRequests'
  | 'issues'
  | 'editor'
  | 'connections'
  | 'general'
  | 'privacy'
  | 'appearance'
  | 'notes'
  | 'uploads'
  | 'languageServers';

export type SettingsPageInfo = {
  id: SettingsPageId;
  path: string;
  title: string;
  description: string;
  /** The heading it sits under in the settings navigation. */
  group: string;
  icon: IconType;
  keywords: string[];
};

const nav = COPY.settings.nav;
const pages = COPY.settings.overview.pages;

export const SETTINGS_PAGES: SettingsPageInfo[] = [
  {
    id: 'profile',
    path: '/settings/profile',
    title: nav.profile,
    description: pages.profile,
    group: nav.account,
    icon: FaUser,
    keywords: ['account', 'name', 'avatar', 'sign out', 'logout']
  },
  {
    id: 'notifications',
    path: '/settings/notifications',
    title: nav.notifications,
    description: pages.notifications,
    group: nav.account,
    icon: FaBell,
    keywords: ['alerts', 'sound', 'quiet', 'popup', 'notify']
  },
  {
    id: 'keyboard',
    path: '/settings/keyboard',
    title: nav.keyboard,
    description: pages.keyboard,
    group: nav.account,
    icon: FaKeyboard,
    keywords: ['shortcuts', 'keys', 'hotkeys', 'bindings', 'vim']
  },
  {
    id: 'diff',
    path: '/settings/diff',
    title: nav.diff,
    description: pages.diff,
    group: nav.review,
    icon: FaColumns,
    keywords: ['appearance', 'theme', 'code', 'font', 'layout']
  },
  {
    id: 'flags',
    path: '/settings/flags',
    title: nav.flagRules,
    description: pages.flags,
    group: nav.review,
    icon: FaFlag,
    keywords: ['rules', 'risk', 'kensa.yml']
  },
  {
    id: 'categories',
    path: '/settings/categories',
    title: nav.fileCategories,
    description: pages.categories,
    group: nav.review,
    icon: FaTags,
    keywords: ['files', 'patterns', 'lockfile', 'tests', 'generated']
  },
  {
    id: 'ai',
    path: '/settings/ai',
    title: nav.ai,
    description: pages.ai,
    group: nav.review,
    icon: FaMagic,
    keywords: ['model', 'llm', 'claude', 'openai', 'assistant']
  },
  {
    id: 'pullRequests',
    path: '/settings/pull-requests',
    title: nav.pullRequests,
    description: pages.pullRequests,
    group: nav.review,
    icon: FaCodeBranch,
    keywords: [
      'merge request',
      'pr',
      'mr',
      'pull request',
      'create',
      'draft',
      'reviewers',
      'template'
    ]
  },
  {
    id: 'issues',
    path: '/settings/issues',
    title: nav.issues,
    description: pages.issues,
    group: nav.review,
    icon: FaListUl,
    keywords: ['work items', 'azure boards', 'delete', 'recycle bin', 'board', 'tickets']
  },
  {
    id: 'editor',
    path: '/settings/editor',
    title: nav.editor,
    description: pages.editor,
    group: nav.desktop,
    icon: FaCode,
    keywords: ['vscode', 'cursor', 'zed', 'clone', 'worktree', 'repos', 'git']
  },
  {
    id: 'connections',
    path: '/settings/connections',
    title: nav.connections,
    description: pages.connections,
    group: nav.providers,
    icon: FaPlug,
    keywords: ['gitlab', 'github', 'azure', 'token', 'login', 'host', 'connection']
  },
  {
    id: 'appearance',
    path: '/settings/appearance',
    title: nav.appearance,
    description: pages.appearance,
    group: nav.general,
    icon: FaPalette,
    keywords: ['zoom', 'scale', 'density', 'compact', 'motion', 'font', 'date', 'time', 'look']
  },
  {
    id: 'general',
    path: '/settings/general',
    title: nav.general,
    description: pages.general,
    group: nav.general,
    icon: FaCog,
    keywords: ['update', 'startup', 'tray', 'sidebar', 'cache', 'version']
  },
  {
    id: 'privacy',
    path: '/settings/privacy',
    title: nav.privacy,
    description: pages.privacy,
    group: nav.general,
    icon: FaEyeSlash,
    keywords: ['private', 'blur', 'hide', 'screen share', 'streaming']
  },
  {
    id: 'notes',
    path: '/settings/notes',
    title: PERSONAL_COPY.settings.nav,
    description: PERSONAL_COPY.settings.description,
    group: nav.desktop,
    icon: FaRegStickyNote,
    keywords: ['notes', 'todo', 'todos', 'checklist', 'reminder', 'personal', 'tasks']
  },
  {
    id: 'uploads',
    path: '/settings/uploads',
    title: S3_COPY.settings.nav,
    description: S3_COPY.settings.description,
    group: nav.general,
    icon: FaCloudUploadAlt,
    keywords: [...S3_COPY.settings.keywords, 'upload', 'images', 'paste', 'attachments']
  },
  {
    id: 'languageServers',
    path: '/settings/language-servers',
    title: LSP_COPY.settings.nav,
    description: LSP_COPY.settings.description,
    group: nav.review,
    icon: FaCode,
    keywords: [
      'lsp',
      'hover',
      'definition',
      'references',
      'typescript',
      'rust',
      'rust-analyzer',
      'gopls'
    ]
  }
];

export const SETTINGS_PAGE_BY_ID = new Map(SETTINGS_PAGES.map((page) => [page.id, page]));

export type ChoiceOption = { value: string | number; label: string };

export type SettingControl =
  /** `key` is absent when the switch is not a saved setting (start at login lives in the OS). */
  | { kind: 'toggle'; key?: SettingKey; sub?: string; subDefault?: boolean }
  | { kind: 'choice'; key: SettingKey; sub?: string; options: ChoiceOption[]; subDefault?: string }
  | { kind: 'text'; key: SettingKey }
  /** A button, a list or a picker on the page. `key` names the setting it edits, if any. */
  | { kind: 'action'; key?: SettingKey };

export type SettingEntry = {
  id: string;
  title: string;
  hint?: string;
  /** Other words people use for it. Matching is not case sensitive. */
  keywords: string[];
  page: SettingsPageId;
  /** The id of the row to scroll to. It is `id` when absent. */
  anchor?: string;
  control: SettingControl;
};

function toggle(key: BooleanKey, rest: Omit<SettingEntry, 'control'>): SettingEntry {
  return { ...rest, control: { kind: 'toggle', key } };
}

function toggleIn(
  key: SettingKey,
  sub: string,
  subDefault: boolean,
  rest: Omit<SettingEntry, 'control'>
): SettingEntry {
  return { ...rest, control: { kind: 'toggle', key, sub, subDefault } };
}

function choice<K extends SettingKey>(
  key: K,
  options: Array<{ value: SettingValue<K> & (string | number); label: string }>,
  rest: Omit<SettingEntry, 'control'>
): SettingEntry {
  return { ...rest, control: { kind: 'choice', key, options } };
}

function text(key: SettingKey, rest: Omit<SettingEntry, 'control'>): SettingEntry {
  return { ...rest, control: { kind: 'text', key } };
}

function action(rest: Omit<SettingEntry, 'control'>, key?: SettingKey): SettingEntry {
  return { ...rest, control: { kind: 'action', key } };
}

const general = COPY.settings.general;
const profile = COPY.settings.profile;
const notifications = COPY.settings.notifications;
const keyboard = COPY.settings.keyboard;
const diff = COPY.settings.diff;
const ai = COPY.settings.ai;
const work = WORK_COPY.settings;
const agentPrompt = WORK_COPY.agentPrompt.settings;
const editor = COPY.settings.editor;
const connections = COPY.settings.connections;
const categories = COPY.settings.categories;
const flags = COPY.settings.flags;
const pr = PR_COPY.settings;
const issuesCopy = COPY.settings.issues;
const cmd = COMMAND_COPY.settings;

const KINDS = ['review', 'rereview', 'mention', 'comments'] as const;
const DESKTOP_KEY = {
  review: 'notifyReviewRequests',
  rereview: 'notifyReReviews',
  mention: 'notifyReplies',
  comments: 'notifyReplies'
} as const;
const CHANNELS = [
  { id: 'desktop', words: ['popup', 'system', 'banner'] },
  { id: 'dot', words: ['red dot', 'badge', 'unread'] },
  { id: 'sound', words: ['audio', 'chime', 'ping'] }
] as const;

const notificationEntries: SettingEntry[] = KINDS.flatMap((kind) =>
  CHANNELS.map((channel): SettingEntry => {
    const info = notifications.events[kind];
    const title = `${info.title}: ${notifications.channels[channel.id]}`;
    const rest = {
      id: `notify-${kind}-${channel.id}`,
      anchor: `notify-${kind}`,
      title,
      hint: info.hint,
      keywords: ['notification', 'alert', ...channel.words],
      page: 'notifications' as const
    };
    return channel.id === 'desktop'
      ? toggle(DESKTOP_KEY[kind], rest)
      : toggleIn(
          channel.id === 'dot' ? 'notifyDot' : 'notifySound',
          kind,
          channel.id === 'dot',
          rest
        );
  })
);

// A voice picker for every event, plus a sound switch for the events with no pop-up or dot.
const soundEntries: SettingEntry[] = SOUND_EVENTS.flatMap((event): SettingEntry[] => {
  const sound = notifications.sound;
  const title = sound.events[event];
  const hint = (sound.eventHints as Record<string, string | undefined>)[event];
  const entries: SettingEntry[] = [
    {
      id: `sound-voice-${event}`,
      anchor: `sound-${event}`,
      title: sound.voiceFor(title),
      hint,
      keywords: ['sound', 'voice', 'chime', 'audio', title.toLowerCase()],
      page: 'notifications',
      control: {
        kind: 'choice',
        key: 'soundVoices',
        sub: event,
        subDefault: DEFAULT_VOICES[event],
        options: SOUND_VOICES.map((value) => ({ value, label: sound.voices[value] }))
      }
    }
  ];
  if (!(MATRIX_EVENTS as readonly string[]).includes(event) && event !== 'push') {
    entries.push(
      toggleIn('notifySound', event, SOUND_DEFAULT_ON[event], {
        id: `notify-${event}-sound`,
        anchor: `sound-${event}`,
        title: `${title}: ${notifications.channels.sound}`,
        hint,
        keywords: ['notification', 'sound', 'audio', 'chime'],
        page: 'notifications'
      })
    );
  }
  return entries;
});

const SHORTCUT_NAMES = COPY.commandMenu.shortcutNames;
const shortcutEntries: SettingEntry[] = (
  Object.keys(SHORTCUT_NAMES) as Array<keyof typeof SHORTCUT_NAMES>
)
  .filter((id) => id !== 'devToolbar' || import.meta.env.DEV)
  .map((id) =>
    action(
      {
        id: `shortcut-${id}`,
        title: SHORTCUT_NAMES[id],
        hint: keyboard.change,
        keywords: ['shortcut', 'key', 'hotkey', 'binding', 'rebind'],
        page: 'keyboard'
      },
      'shortcutOverrides'
    )
  );

const categoryEntries: SettingEntry[] = (
  Object.keys(categories.names) as Array<keyof typeof categories.names>
).map((id): SettingEntry => ({
  id: `category-${id}`,
  title: `${categories.names[id].title}: ${categories.behavior}`,
  hint: categories.names[id].hint,
  keywords: ['file category', 'pattern', 'glob', 'collapse', 'hide', id],
  page: 'categories',
  control: {
    kind: 'choice',
    key: 'categoryBehavior',
    sub: id,
    subDefault: 'show',
    options: (['show', 'collapse', 'hide'] as const).map((value) => ({
      value,
      label: categories.behaviors[value]
    }))
  }
}));

const sizes = ['11', '12', '12.5', '13', '14', '15', '16'];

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
/** The rows of the uploads page: a bucket of your own. */
function uploadEntries(): SettingEntry[] {
  const copy = S3_COPY.settings;
  const page = 'uploads' as const;
  const words = [...copy.keywords, 'upload', 'storage', 'paste', 'drop', 'image', 'file'];
  const row = (id: string, title: string, hint: string, extra: string[]) =>
    action({ id: `uploads-s3-${id}`, title, hint, keywords: [...words, ...extra], page });
  return [
    toggle('uploadsS3', {
      id: 'uploads-s3',
      title: copy.useAll,
      hint: copy.useAllHint,
      keywords: [...words, 'host', 'attachments', 'own bucket'],
      page
    }),
    row('endpoint', copy.endpoint, copy.endpointHint, ['url', 'address', 'service']),
    row('bucket', copy.bucket, copy.bucketHint, ['name']),
    row('region', copy.region, copy.regionHint, ['us-east-1', 'auto']),
    row('prefix', copy.prefix, copy.prefixHint, ['folder', 'path']),
    row('public-url', copy.publicUrl, copy.publicUrlHint, ['cdn', 'domain', 'link']),
    row('path-style', copy.pathStyle, copy.pathStyleHint, ['virtual hosted', 'addressing']),
    row('access-key', copy.accessKeyId, copy.accessKeyIdHint, ['key id', 'credentials', 'akia']),
    row('secret', copy.secret, copy.secretHintNone, [
      'secret key',
      'password',
      'keychain',
      'credentials'
    ]),
    row('test', copy.test, copy.testHint, ['check', 'verify', 'connection'])
  ];
}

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

export const SETTING_ENTRIES: SettingEntry[] = [
  // Shell and appearance
  ...shellEntries,
  // General
  action({
    id: 'sidebar-customize',
    title: COPY.sidebar.customize.title,
    hint: COPY.sidebar.customize.hint,
    keywords: ['sidebar', 'hide', 'reorder', 'badge', 'items', 'layout'],
    page: 'general'
  }),
  action({
    id: 'app-version',
    title: general.version,
    hint: COPY.update.check,
    keywords: ['update', 'upgrade', 'check for updates', 'release'],
    page: 'general'
  }),
  {
    id: 'start-at-login',
    title: COPY.autostart.title,
    hint: COPY.autostart.hint,
    keywords: ['autostart', 'startup', 'boot', 'login', 'launch'],
    page: 'general',
    control: { kind: 'toggle' }
  },
  toggle('closeToTray', {
    id: 'close-to-tray',
    title: COPY.tray.closeTitle,
    hint: COPY.tray.closeHint,
    keywords: ['tray', 'background', 'close', 'quit', 'minimise', 'notification area'],
    page: 'general'
  }),
  toggle('startMinimized', {
    id: 'start-minimized',
    title: COPY.tray.minimizedTitle,
    hint: COPY.tray.minimizedHint,
    keywords: ['tray', 'startup', 'boot', 'login', 'hidden', 'minimised', 'autostart'],
    page: 'general'
  }),
  toggle('autoUpdate', {
    id: 'auto-update',
    title: COPY.update.auto,
    hint: COPY.update.autoHint,
    keywords: ['update', 'upgrade', 'automatic', 'download'],
    page: 'general'
  }),
  action({
    id: 'clear-cache',
    title: general.cache,
    hint: general.cacheHint,
    keywords: ['clear', 'storage', 'disk', 'size', 'reset', 'delete'],
    page: 'general'
  }),
  // Profile
  text('profileName', {
    id: 'profile-name',
    title: profile.you,
    hint: profile.youHint,
    keywords: ['name', 'display name', 'username', 'me'],
    page: 'profile'
  }),
  action(
    {
      id: 'profile-picture',
      title: profile.picture,
      hint: profile.pictureHint,
      keywords: ['avatar', 'photo', 'image', 'icon'],
      page: 'profile'
    },
    'profileAvatar'
  ),
  action({
    id: 'device-data',
    title: profile.device,
    hint: profile.openData,
    keywords: ['data folder', 'app data', 'files', 'database'],
    page: 'profile'
  }),
  action({
    id: 'sign-out',
    title: profile.signOut,
    hint: profile.signOutHint,
    keywords: ['logout', 'log out', 'disconnect', 'remove accounts'],
    page: 'profile'
  }),
  // Notifications
  ...notificationEntries,
  ...soundEntries,
  action(
    {
      id: 'sound-volume',
      title: notifications.sound.volume,
      hint: notifications.sound.volumeHint,
      keywords: ['sound', 'volume', 'loud', 'quiet', 'audio', 'mute'],
      page: 'notifications'
    },
    'soundVolume'
  ),
  toggle('soundMuteFocused', {
    id: 'sound-mute-focused',
    title: notifications.sound.muteFocused,
    hint: notifications.sound.muteFocusedHint,
    keywords: ['sound', 'mute', 'focus', 'silent', 'audio', 'window'],
    page: 'notifications'
  }),
  choice(
    'snoozeHour',
    [6, 7, 8, 9, 10, 11, 12].map((value) => ({
      value,
      label: `${String(value).padStart(2, '0')}:00`
    })),
    {
      id: 'snooze-hour',
      title: notifications.snoozeHour,
      hint: notifications.snoozeHourHint,
      keywords: ['snooze', 'morning', 'later', 'remind', 'time'],
      page: 'notifications'
    }
  ),
  toggle('quietHours', {
    id: 'quiet-hours',
    title: notifications.quiet,
    hint: notifications.quietHint,
    keywords: ['do not disturb', 'dnd', 'night', 'silence', 'mute', 'schedule'],
    page: 'notifications'
  }),
  text('quietFrom', {
    id: 'quiet-between',
    title: notifications.quietBetween,
    hint: notifications.quietBetweenHint,
    keywords: ['quiet hours', 'night', 'time', 'from', 'until', 'schedule'],
    page: 'notifications'
  }),
  // Keyboard
  choice(
    'shortcutPreset',
    (['default', 'vim', 'gitlab'] as const).map((value) => ({
      value,
      label: keyboard.presets[value]
    })),
    {
      id: 'shortcut-preset',
      title: keyboard.preset,
      hint: keyboard.presetHint,
      keywords: ['shortcuts', 'keys', 'vim', 'keybindings', 'hotkeys', 'preset'],
      page: 'keyboard'
    }
  ),
  ...shortcutEntries,
  // Diff and review
  choice(
    'diffStyle',
    [
      { value: 'unified', label: diff.unified },
      { value: 'split', label: diff.split }
    ],
    {
      id: 'diff-layout',
      title: diff.layout,
      hint: diff.layoutHint,
      keywords: ['unified', 'split', 'side by side', 'inline', 'view'],
      page: 'diff'
    }
  ),
  choice(
    'theme',
    (['system', 'dark', 'light'] as const).map((value) => ({ value, label: diff.themes[value] })),
    {
      id: 'theme',
      title: diff.theme,
      hint: diff.themeHint,
      keywords: ['dark mode', 'light mode', 'appearance', 'colour', 'color', 'night'],
      page: 'diff'
    }
  ),
  choice(
    'diffThemeDark',
    DARK_DIFF_THEMES.map((item) => ({ value: item.id, label: item.label })),
    {
      id: 'code-theme-dark',
      title: diff.codeThemeDark,
      hint: diff.codeThemeHint,
      keywords: ['syntax', 'highlight', 'colours', 'code theme', 'dracula', 'nord', 'monokai'],
      page: 'diff'
    }
  ),
  choice(
    'diffThemeLight',
    LIGHT_DIFF_THEMES.map((item) => ({ value: item.id, label: item.label })),
    {
      id: 'code-theme-light',
      title: diff.codeThemeLight,
      keywords: ['syntax', 'highlight', 'colours', 'code theme'],
      page: 'diff'
    }
  ),
  choice(
    'diffThemeBackground',
    [
      { value: 'app', label: diff.backgroundApp },
      { value: 'theme', label: diff.backgroundTheme }
    ],
    {
      id: 'code-theme-background',
      title: diff.themeBackground,
      hint: diff.themeBackgroundHint,
      keywords: ['background', 'code theme', 'colour'],
      page: 'diff'
    }
  ),
  choice(
    'diffFontSize',
    sizes.map((size) => ({ value: Number(size), label: `${size} px` })),
    {
      id: 'font-size',
      title: diff.fontSize,
      hint: diff.fontSizeHint,
      keywords: ['text size', 'zoom', 'bigger', 'smaller', 'code font'],
      page: 'diff'
    }
  ),
  choice(
    'diffTabSize',
    ['2', '4', '8'].map((size) => ({ value: Number(size), label: size })),
    {
      id: 'tab-size',
      title: diff.tabSize,
      hint: diff.tabSizeHint,
      keywords: ['indent', 'tabs', 'spaces', 'width'],
      page: 'diff'
    }
  ),
  toggle('diffLineNumbers', {
    id: 'line-numbers',
    title: diff.lineNumbers,
    hint: diff.lineNumbersHint,
    keywords: ['gutter', 'numbers', 'lines'],
    page: 'diff'
  }),
  choice(
    'diffIndicators',
    (['bars', 'classic', 'none'] as const).map((value) => ({
      value,
      label: diff.indicatorOptions[value]
    })),
    {
      id: 'indicators',
      title: diff.indicators,
      hint: diff.indicatorsHint,
      keywords: ['plus', 'minus', 'bars', 'added', 'removed', 'markers'],
      page: 'diff'
    }
  ),
  choice(
    'diffHighlight',
    (['word-alt', 'word', 'char', 'none'] as const).map((value) => ({
      value,
      label: diff.highlightOptions[value]
    })),
    {
      id: 'highlight',
      title: diff.highlight,
      hint: diff.highlightHint,
      keywords: ['word diff', 'inline changes', 'character', 'emphasis'],
      page: 'diff'
    }
  ),
  toggle('diffWrap', {
    id: 'wrap',
    title: diff.wrap,
    hint: diff.wrapHint,
    keywords: ['word wrap', 'long lines', 'scroll', 'horizontal'],
    page: 'diff'
  }),
  toggle('autoSplit', {
    id: 'auto-split',
    title: diff.autoSplit,
    hint: diff.autoSplitHint,
    keywords: ['wide', 'split', 'side by side', 'responsive'],
    page: 'diff'
  }),
  toggle('flaggedFirst', {
    id: 'flagged-first',
    title: diff.flaggedFirst,
    hint: diff.flaggedFirstHint,
    keywords: ['order', 'sort', 'files', 'risky', 'top'],
    page: 'diff'
  }),
  choice(
    'collapseLong',
    [
      { value: 0, label: diff.never },
      { value: 200, label: diff.overLines(200) },
      { value: 400, label: diff.overLines(400) },
      { value: 800, label: diff.overLines(800) }
    ],
    {
      id: 'collapse-long',
      title: diff.collapseLong,
      hint: diff.collapseLongHint,
      keywords: ['fold', 'large files', 'big diff', 'long'],
      page: 'diff'
    }
  ),
  toggle('ignoreWhitespace', {
    id: 'ignore-whitespace',
    title: diff.ignoreSpace,
    hint: diff.ignoreSpaceHint,
    keywords: ['whitespace', 'spaces', 'blank', 'indent'],
    page: 'diff'
  }),
  toggle('markViewedOnScroll', {
    id: 'viewed-scroll',
    title: diff.viewedScroll,
    hint: diff.viewedScrollHint,
    keywords: ['viewed', 'mark', 'read', 'tick', 'scroll'],
    page: 'diff'
  }),
  choice(
    'viewedPolicy',
    [
      { value: 'unmark', label: diff.viewedUnmark },
      { value: 'keep', label: diff.viewedKeep }
    ],
    {
      id: 'viewed-policy',
      title: diff.viewedPolicy,
      hint: diff.viewedPolicyHint,
      keywords: ['viewed', 'push', 'changed file', 'unmark', 're-review'],
      page: 'diff'
    }
  ),
  toggle('openSinceReview', {
    id: 'open-since',
    title: diff.openSince,
    hint: diff.openSinceHint,
    keywords: ['re-review', 'since last review', 'new changes', 'version'],
    page: 'diff'
  }),
  choice(
    'commentOrder',
    [
      { value: 'oldest', label: diff.oldestFirst },
      { value: 'latest', label: diff.latestFirst }
    ],
    {
      id: 'comment-order',
      title: diff.commentOrder,
      hint: diff.commentOrderHint,
      keywords: ['comments', 'activity', 'newest', 'latest', 'oldest', 'sort', 'order', 'timeline'],
      page: 'diff'
    }
  ),
  choice(
    'replyOrder',
    [
      { value: 'oldest', label: diff.oldestFirst },
      { value: 'latest', label: diff.latestFirst }
    ],
    {
      id: 'reply-order',
      title: diff.replyOrder,
      hint: diff.replyOrderHint,
      keywords: ['replies', 'thread', 'newest', 'latest', 'oldest', 'sort', 'order'],
      page: 'diff'
    }
  ),
  toggle('collapseResolved', {
    id: 'collapse-resolved',
    title: diff.collapseResolved,
    hint: diff.collapseResolvedHint,
    keywords: ['resolved', 'threads', 'fold', 'hide', 'comments'],
    page: 'diff'
  }),
  toggle('showSystemEvents', {
    id: 'system-events',
    title: diff.systemEvents,
    hint: diff.systemEventsHint,
    keywords: ['events', 'pushes', 'label changes', 'activity', 'timeline', 'system notes'],
    page: 'diff'
  }),
  choice(
    'commentTimes',
    [
      { value: 'relative', label: diff.timesRelative },
      { value: 'absolute', label: diff.timesAbsolute }
    ],
    {
      id: 'comment-times',
      title: diff.commentTimes,
      hint: diff.commentTimesHint,
      keywords: ['time', 'timestamp', 'date', 'ago', 'relative', 'absolute', 'comments'],
      page: 'diff'
    }
  ),
  // Flag rules and file categories
  action(
    {
      id: 'flag-rules',
      title: COPY.settings.nav.flagRules,
      hint: COPY.settings.overview.pages.flags,
      keywords: ['flags', 'risk', 'migration', 'secrets', 'ci', 'pattern', 'severity', 'rule'],
      page: 'flags'
    },
    'flagRules'
  ),
  action({
    id: 'flag-import',
    anchor: 'flag-rules',
    title: flags.import,
    keywords: ['kensa.yml', 'yaml', 'load', 'team rules', 'config'],
    page: 'flags'
  }),
  action({
    id: 'flag-export',
    anchor: 'flag-rules',
    title: flags.export,
    keywords: ['kensa.yml', 'yaml', 'save', 'team rules', 'config', 'download'],
    page: 'flags'
  }),
  action(
    {
      id: 'file-categories',
      title: COPY.settings.nav.fileCategories,
      hint: categories.description,
      keywords: ['patterns', 'glob', 'lockfile', 'generated', 'tests', 'binary'],
      page: 'categories'
    },
    'fileCategories'
  ),
  ...categoryEntries,
  // AI
  toggle('aiEnabled', {
    id: 'ai-enabled',
    title: ai.enable,
    hint: ai.enableHint,
    keywords: ['ai', 'llm', 'model', 'assistant', 'gpt', 'claude', 'on', 'off', 'enable'],
    page: 'ai'
  }),
  choice(
    'aiProvider',
    (['anthropic', 'openai', 'claude-code', 'codex'] as const).map((value) => ({
      value,
      label: ai.providers[value]
    })),
    {
      id: 'ai-provider',
      title: ai.provider,
      hint: ai.providerHint,
      keywords: ['anthropic', 'openai', 'claude code', 'codex', 'model provider', 'llm'],
      page: 'ai'
    }
  ),
  action({
    id: 'ai-key',
    title: ai.key,
    hint: ai.keyNeeded,
    keywords: ['api key', 'token', 'secret', 'password', 'keychain', 'credentials'],
    page: 'ai'
  }),
  text('aiBaseUrl', {
    id: 'ai-base-url',
    title: ai.baseUrl,
    hint: ai.baseUrlHint,
    keywords: ['endpoint', 'url', 'openai compatible', 'proxy', 'ollama', 'local model'],
    page: 'ai'
  }),
  text('aiModel', {
    id: 'ai-model',
    title: ai.model,
    hint: ai.modelHint,
    keywords: ['sonnet', 'opus', 'haiku', 'gpt', 'llm', 'name'],
    page: 'ai'
  }),
  choice(
    'aiStructured',
    (['automatic', 'prompt'] as const).map((value) => ({
      value,
      label: ai.structuredOptions[value]
    })),
    {
      id: 'ai-structured',
      title: ai.structured,
      hint: ai.structuredHint,
      keywords: ['json', 'schema', 'structured output', 'tool call', 'prompt only', 'format'],
      page: 'ai'
    }
  ),
  action({
    id: 'ai-test',
    title: ai.test,
    hint: ai.testHint,
    keywords: ['check', 'try', 'connection', 'works'],
    page: 'ai'
  }),
  ...(['guide', 'summary', 'jobs', 'review', 'prDescription', 'conflicts', 'judge'] as const).map(
    (feature) =>
      toggleIn('aiFeatures', feature, true, {
        id: `ai-feature-${feature}`,
        title: ai.features[feature].title,
        hint: ai.features[feature].hint,
        keywords: ['ai', 'feature', 'llm', feature],
        page: 'ai'
      })
  ),
  toggle('judgeAuto', {
    id: 'judge-auto',
    title: WORK_COPY.judge.settings.auto,
    hint: WORK_COPY.judge.settings.autoHint,
    keywords: ['judge', 'comments', 'threads', 'automatic', 'open a request', 'tokens'],
    page: 'ai'
  }),
  choice(
    'judgeMaxThreads',
    [6, 12, 24, 48].map((value) => ({ value, label: String(value) })),
    {
      id: 'judge-max',
      title: WORK_COPY.judge.settings.max,
      hint: WORK_COPY.judge.settings.maxHint,
      keywords: ['judge', 'batch', 'limit', 'threads', 'cap'],
      page: 'ai'
    }
  ),
  choice(
    'aiAutoGuide',
    (['off', 'open', 'review', 'all'] as const).map((value) => ({
      value,
      label: ai.autoOptions[value]
    })),
    {
      id: 'ai-auto-guide',
      title: ai.autoGuide,
      hint: ai.autoGuideHint,
      keywords: ['automatic', 'guide', 'draft', 'tokens', 'cost'],
      page: 'ai'
    }
  ),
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
  }),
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
  }),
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
  ),
  // Accounts and hosts
  action({
    id: 'add-connection',
    title: connections.addConnection,
    hint: connections.description,
    keywords: ['gitlab', 'github', 'azure devops', 'token', 'login', 'account', 'host', 'connect'],
    page: 'connections'
  }),
  action({
    id: 'run-setup',
    title: COPY.onboarding.runAgain,
    keywords: ['onboarding', 'setup', 'welcome', 'wizard', 'again'],
    page: 'connections'
  }),
  // Privacy. The page and the key come with the privacy change; the entry works once they exist.
  choice(
    'privacyMode',
    (['off', 'blur', 'hide'] as const).map((value) => ({
      value,
      label: COPY.settings.privacyModes[value]
    })),
    {
      id: 'privacy-mode',
      title: COPY.settings.privacyTitle,
      hint: COPY.settings.overview.pages.privacy,
      keywords: [
        'privacy',
        'private',
        'blur',
        'hide',
        'streaming',
        'screen share',
        'screenshare',
        'demo',
        'redact'
      ],
      page: 'privacy'
    }
  ),
  // Notes and todos
  ...personalEntries(),
  // Uploads to your own bucket
  ...uploadEntries(),
  // Language servers
  toggle('lspEnabled', {
    id: 'language-servers-enabled',
    title: LSP_COPY.settings.enabled,
    hint: LSP_COPY.settings.enabledHint,
    keywords: [
      'lsp',
      'language server',
      'hover',
      'definition',
      'references',
      'intellisense',
      'type'
    ],
    page: 'languageServers'
  })
];

export const SETTING_BY_ID = new Map(SETTING_ENTRIES.map((entry) => [entry.id, entry]));

/** The element id a page gives the row of this entry. */
export const anchorOf = (entry: SettingEntry) => entry.anchor ?? entry.id;

/** Catch a mistake in the registry while developing. It never runs in a build. */
export function checkRegistry(entries: SettingEntry[] = SETTING_ENTRIES): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const defaults = SETTING_DEFAULTS as Record<string, unknown>;
  for (const entry of entries) {
    if (seen.has(entry.id)) problems.push(`Two entries use the id "${entry.id}".`);
    seen.add(entry.id);
    if (!SETTINGS_PAGE_BY_ID.has(entry.page)) problems.push(`${entry.id}: unknown page.`);
    const key = 'key' in entry.control ? entry.control.key : undefined;
    if (key !== undefined && !(key in defaults)) {
      problems.push(`${entry.id}: "${key}" is not in SETTING_DEFAULTS.`);
    }
    if (entry.control.kind === 'choice') {
      const base = defaults[entry.control.key];
      const expected = entry.control.sub ? undefined : typeof base;
      for (const option of entry.control.options) {
        if (expected && typeof option.value !== expected) {
          problems.push(`${entry.id}: option "${option.label}" has the wrong type.`);
        }
      }
    }
  }
  return problems;
}

if (import.meta.env.DEV) {
  for (const problem of checkRegistry()) console.error(`[settings registry] ${problem}`);
}
