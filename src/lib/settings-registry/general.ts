import { COPY } from '@/constants';

import { toggle, action } from './helpers';
import type { SettingEntry } from './types';

const general = COPY.settings.general;

export const GENERAL_ENTRIES: SettingEntry[] = [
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
  })
];
