import type { CustomServer } from '@/lib/bindings.gen';
import { DEFAULT_PRIORITY, type PriorityConfig } from '@/lib/command-priority';
import type { Learned } from '@/lib/command-rank';
import type { BadgeStyle, Visibility } from '@/lib/sidebar-items';
import type { Tab } from '@/lib/tabs-model';

import { SIDEBAR_WIDTH } from '@/constants';
import {
  DEFAULT_FILE_CATEGORIES,
  DEFAULT_FLAG_RULES,
  type FileCategory,
  type FlagRule
} from '@/constants/flags';

/** What the Issues list shows. It is saved, so the list opens the way it was left. */
export type IssuesView = {
  scope: 'assigned' | 'sprint' | 'recent' | 'created' | 'all';
  /** A query saved on the host, which then takes the place of the scope and of "Show closed". */
  savedQuery: { instanceId: number; project: string; id: string; name: string } | null;
  status: string[];
  priority: number[];
  assignee: string[];
  labels: string[];
  projects: string[];
  /** Types of issue, such as Bug or Epic. */
  kinds: string[];
  iterations: string[];
  /** Only what changed within this long. */
  updated: 'any' | '1d' | '7d' | '30d' | '90d';
  /** The fields whose chip reads "is not": the issues that have none of the chosen values. */
  exclude: string[];
  /** Pull request filters: `has`, `none`, `open` or `merged`. */
  requests: string[];
  showClosed: boolean;
};

export const DEFAULT_ISSUES_VIEW: IssuesView = {
  scope: 'assigned',
  savedQuery: null,
  status: [],
  priority: [],
  assignee: [],
  labels: [],
  projects: [],
  kinds: [],
  iterations: [],
  updated: 'any',
  exclude: [],
  requests: [],
  showClosed: false
};

export type SavedIssuesView = { id: string; name: string; view: IssuesView };

/** A reviewer saved as a default. `id` is what the host takes: a user id, a login or an identity id. */
type PrPerson = { id: string; name: string; username: string };

/** What privacy mode can cover. Each kind has a switch on the Privacy page. */
export const PRIVATE_KINDS = [
  'name',
  'avatar',
  'email',
  'path',
  'title',
  'body',
  'branch',
  'secret'
] as const;
export type PrivateKind = (typeof PRIVATE_KINDS)[number];
export type PrivacyMode = 'off' | 'blur' | 'hide';

export const DEFAULT_PRIVACY_SCOPE: Record<PrivateKind, boolean> = {
  name: true,
  avatar: true,
  email: true,
  path: true,
  title: true,
  body: true,
  branch: true,
  secret: true
};

/** Every saved setting with its default. The value is stored as JSON. */
export const SETTING_DEFAULTS = {
  sidebarWidth: SIDEBAR_WIDTH,
  // Shell and appearance
  /** The page zoom in percent, 90 to 125. */
  uiScale: 100,
  density: 'comfortable' as 'comfortable' | 'compact',
  /** `system` follows the operating system. */
  reduceMotion: 'system' as 'system' | 'on' | 'off',
  uiFont: 'geist' as 'geist' | 'system',
  /** A font family for code and diffs. Empty uses Geist Mono. */
  monoFont: '',
  dateFormat: 'relative' as 'relative' | 'absolute' | 'both',
  timeFormat: 'auto' as 'auto' | '12' | '24',
  spellcheck: true,
  startPage: 'inbox' as 'inbox' | 'issues' | 'last',
  sidebarStartsCollapsed: false,
  /** With the sidebar hidden, hovering the left edge slides it over the page. */
  sidebarPeek: true,
  /** A strip of tabs for open requests, issues and local repositories. */
  tabs: false,
  /** The command menu learns from picks. It keeps them on this machine only. */
  commandLearning: true,
  /** Learned scores of the command menu, by item id. See `command-rank.ts`. */
  commandLearned: {} as Learned,
  /** Priorities of the command menu: per group, the group order and marked items. */
  commandPriority: DEFAULT_PRIORITY as PriorityConfig,
  /** The items picked last in the command menu, newest first. */
  commandRecents: [] as string[],
  /** The open tabs, kept so they come back after a restart. */
  openTabs: [] as Tab[],
  /** The master switch for the questions that come before a discard or a delete. */
  confirmDestructive: true,
  alwaysOnTop: false,
  /** The ids of the settings changed last, newest first. The command menu lists them. */
  settingsRecent: [] as string[],
  localReposOpen: true,
  repoListWidth: 340,
  diffStyle: 'unified' as 'unified' | 'split',
  /** How tall the rows of the commit history are. */
  historyDensity: 'compact' as 'compact' | 'comfortable',
  notifyReviewRequests: true,
  notifyReReviews: true,
  notifyReplies: true,
  notifyDot: {} as Record<string, boolean>,
  notifySound: {} as Record<string, boolean>,
  /** The voice picked per event. An event with no entry uses its default voice. */
  soundVoices: {} as Record<string, string>,
  soundVolume: 70,
  /** No sounds while the Kensa window has focus: you are looking at it already. */
  soundMuteFocused: false,
  quietHours: false,
  quietFrom: '22:00',
  quietTo: '08:00',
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
  shortcutPreset: 'default' as 'default' | 'vim' | 'gitlab',
  markViewedOnScroll: false,
  ignoreWhitespace: false,
  statFiltersChanges: false,
  shortcutOverrides: {} as Record<string, string>,
  categoryBehavior: {
    tests: 'show',
    dependencies: 'collapse',
    generated: 'hide',
    binaries: 'show'
  } as Record<string, 'show' | 'collapse' | 'hide'>,
  flagHits: {} as Record<string, Record<string, number>>,
  profileName: '',
  profileAvatar: '',
  aiEnabled: false,
  aiProvider: 'anthropic' as 'anthropic' | 'openai' | 'claude-code' | 'codex',
  aiModel: 'claude-sonnet-5-5',
  aiBaseUrl: '',
  aiStructured: 'automatic' as 'automatic' | 'prompt',
  aiMaxLines: 4000,
  aiAutoGuide: 'off' as 'off' | 'open' | 'review' | 'all',
  aiFeatures: {
    guide: true,
    summary: true,
    jobs: true,
    review: true,
    checks: true,
    prDescription: true,
    conflicts: true,
    judge: true
  } as Record<string, boolean>,
  aiCache: {} as Record<string, string>,
  guideReviewed: {} as Record<string, string[]>,
  focusInstance: 0,
  flaggedFirst: true,
  viewedPolicy: 'unmark' as 'unmark' | 'keep',
  collapseLong: 400,
  autoSplit: false,
  openSinceReview: false,
  /** Activity of a request: oldest first or latest first. */
  commentOrder: 'oldest' as 'oldest' | 'latest',
  /** Replies inside a thread. The first comment stays on top. */
  replyOrder: 'oldest' as 'oldest' | 'latest',
  collapseResolved: false,
  showSystemEvents: true,
  commentTimes: 'relative' as 'relative' | 'absolute',
  snoozeHour: 9,
  editorOpenAtLine: true,
  checkoutMethod: 'switch' as 'switch' | 'worktree',
  worktreeFolder: '',
  projectRepoLinks: {} as Record<string, number>,
  diffWrap: false,
  diffLineNumbers: true,
  diffIndicators: 'bars' as 'bars' | 'classic' | 'none',
  diffHighlight: 'word-alt' as 'word-alt' | 'word' | 'char' | 'none',
  diffFontSize: 12.5,
  diffTabSize: 4,
  diffThemeDark: 'pierre-dark',
  diffThemeLight: 'pierre-light',
  diffThemeBackground: 'app' as 'app' | 'theme',
  closeToTray: false,
  startMinimized: true,
  pausedUntil: 0,
  hiddenFiles: {} as Record<string, string[]>,
  filesPanelWidth: 300,
  filesPanelOpen: true,
  fileListView: 'flat' as 'flat' | 'tree',
  viewedFiles: {} as Record<string, Record<string, string>>,
  snoozed: {} as Record<string, number>,
  flagRules: DEFAULT_FLAG_RULES as FlagRule[],
  fileCategories: DEFAULT_FILE_CATEGORIES as FileCategory[],
  issuesView: DEFAULT_ISSUES_VIEW,
  issuesSavedViews: [] as SavedIssuesView[],
  issuesCollapsed: ['done', 'canceled'] as string[],
  issuesLayout: 'list' as 'list' | 'board',
  /** Board columns the user pinned: true hides one, false shows one. A column not listed hides while it is empty. */
  issuesBoardHidden: {} as Record<string, boolean>,
  /** How the list groups its rows: none, by status, or nested under parents. */
  issuesGrouping: 'status' as 'flat' | 'status' | 'tree',
  /** The branches of the parent tree that are closed. A branch not listed is open. */
  issuesTreeCollapsed: [] as string[],
  /** Whether the Hidden columns panel at the right edge of the board is open. */
  issuesHiddenPanel: true,
  /** The project and type the last new issue used, so the next one starts there. */
  issuesCreateLast: { instanceId: 0, project: '', kind: '' },
  /** Which properties issues show on rows and cards. Missing ones use the defaults in `issues-display.ts`. */
  issuesDisplay: {} as Record<string, boolean>,
  issuesFixtures: false,
  /** Ask before an issue is deleted. It goes to the recycle bin, so the question can be turned off. */
  issuesConfirmDelete: true,
  /** What the Issues page starts with when Kensa starts. `last` keeps the way it was left. */
  issuesOpenAs: 'last' as 'last' | 'list' | 'board' | 'tree',
  issuesOpenScope: 'last' as 'last' | 'assigned' | 'sprint' | 'recent' | 'created' | 'all',
  issuesOpenClosed: 'last' as 'last' | 'show' | 'hide',
  privacyMode: 'off' as 'off' | 'blur' | 'hide',
  privacyScope: DEFAULT_PRIVACY_SCOPE,
  privacyBlurOnBlur: false,
  /** Seconds of silence after which a commit or push is stopped. `0` means never. */
  gitHookTimeoutSecs: 600,
  gitNoVerifyDefault: false,
  gitChecksPanel: 'always' as 'always' | 'failure',
  /** When the drawer appears at all: only for runs with hooks, or for every commit, push and pull. */
  gitPanelWhen: 'hooks' as 'hooks' | 'always',
  /** A sound when a push finishes: never, only when hooks ran (they take a while), or every time. */
  gitPushSound: 'checks' as 'off' | 'checks' | 'always',
  gitRepoChoices: {} as Record<string, { panel?: 'always' | 'failure'; noVerify?: boolean }>,
  /** GitHub has no API for attachments. When on, Kensa commits an uploaded file to the repository. */
  uploadsGithubRepo: false,
  /** The branch that holds those files. Rust makes it from the default branch when it is missing. */
  uploadsGithubBranch: 'kensa-uploads',
  /** Send every pasted or dropped file to the user's own S3-compatible bucket. The secret key is in the keychain. */
  uploadsS3: false,
  uploadsS3Config: {
    endpoint: '',
    bucket: '',
    region: '',
    prefix: '',
    publicUrl: '',
    pathStyle: false,
    accessKeyId: ''
  },
  /** Which pasted or dropped files get a random name: none, generic ones such as image.png, or all. */
  uploadNames: 'generic' as 'off' | 'generic' | 'all',
  /** Pull requests: which branch the dialog aims at, and what it fills in. */
  prTargetStrategy: 'default' as 'default' | 'last',
  /** The target branch last used, by `instance:project`. */
  prLastTarget: {} as Record<string, string>,
  prDraftDefault: false,
  prTitleFrom: 'commit' as 'commit' | 'branch' | 'workItem',
  prUseTemplate: true,
  prDeleteSource: false,
  prSquash: false,
  /** What the squash commit message holds under its subject when a request is merged. */
  mergeMessageBody: 'description' as 'description' | 'commits' | 'none',
  /** Reviewers added to a new request, by `instance` for a host and `instance:project` for one project. */
  prDefaultReviewers: {} as Record<string, PrPerson[]>,
  prAutoAssign: false,
  prLinkWorkItems: true,
  prOpenIn: 'kensa' as 'kensa' | 'browser',
  prAiStyle: 'detailed' as 'concise' | 'detailed' | 'template',
  prAiLanguage: 'English',
  prAiTestPlan: false,
  prAiNoFileList: true,
  /** Draft the title and description with the model as soon as the dialog opens. */
  prAutoDescription: false,
  /** Merge conflicts: how a conflict is brought together, and what happens after the commit. */
  conflictStrategy: 'merge' as 'merge' | 'rebase',
  conflictPush: true,
  conflictDiff3: true,
  conflictAutoOpen: false,
  /** Personal notes and todos: where the card shows, and how its lists behave. */
  personalOnRequests: true,
  personalOnIssues: true,
  personalOnBranches: true,
  personalBadge: true,
  personalPlacement: 'side' as 'side' | 'below',
  personalConfirmDelete: true,
  personalDefaultScope: 'here' as 'here' | 'general',
  personalSort: 'manual' as 'manual' | 'newest' | 'oldest',
  personalDoneMode: 'show' as 'show' | 'hide' | 'afterDays',
  personalDoneDays: 7,
  personalFormat: 'markdown' as 'markdown' | 'plain',
  /** A desktop notification when a todo comes due. Off until the user turns it on. */
  personalRemind: false,
  /** The todos already reminded, by id, with the due text they were reminded for. */
  personalReminded: {} as Record<string, string>,
  /** Whether the strip beside the branch is open. */
  personalStripOpen: true,
  /** Work on this: the name of a branch made for an issue. `{type}`, `{id}` and `{slug}` are filled in. */
  workBranchTemplate: '{type}/{id}-{slug}',
  /** What to do with uncommitted changes when the clone itself switches branch. */
  workDirty: 'ask' as 'ask' | 'stash' | 'worktree',
  workOpenEditor: false,
  /** Move the work item to its in-progress state and assign it to me when a branch starts from it. */
  workIssueStart: 'ask' as 'off' | 'ask' | 'auto',
  /** The sections of the instant handover note. A section is on unless it is set to `false`. */
  handoverSections: {} as Record<string, boolean>,
  /** The first lines of the prompt that Copy as a prompt builds for a coding agent. */
  agentPromptHeader:
    'You are working in this project. Address the open review comments on the merge request below.',
  /** The closing instructions of that prompt. */
  agentPromptFooter:
    'Make the changes the comments ask for.\nKeep them minimal and do not refactor code the comments do not mention.\nRun the project checks (format, lint, type check, tests) and fix what fails.\nDo not push, do not post comments and do not resolve threads.',
  agentPromptResolved: false,
  agentPromptDrafts: true,
  /** AI narratives of handover notes, by request and head commit. The newest few are kept. */
  handoverCache: {} as Record<string, string>,
  /** Verdicts of the comment judge, by thread and head commit. The newest few are kept. */
  judgeCache: {} as Record<string, string>,
  judgeAuto: false,
  judgeMaxThreads: 12,
  /** Hover and go to definition in diffs, through language servers on this computer. */
  lspEnabled: true,
  /** Ids of servers the user turned off. */
  lspDisabled: [] as string[],
  /** Servers the user added. */
  lspCustom: [] as CustomServer[]
};

export type SettingKey = keyof typeof SETTING_DEFAULTS;
