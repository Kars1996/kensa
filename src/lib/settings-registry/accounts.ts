import { COPY } from '@/constants';

import { choice, action } from './helpers';
import type { SettingEntry } from './types';

const connections = COPY.settings.connections;

export const ACCOUNT_ENTRIES: SettingEntry[] = [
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
  )
];
