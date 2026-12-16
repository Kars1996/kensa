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

import { COPY, LSP_COPY, PERSONAL_COPY, S3_COPY } from '@/constants';

import type { SettingsPageInfo } from './types';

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
