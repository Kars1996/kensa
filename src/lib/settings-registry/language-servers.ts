import { LSP_COPY } from '@/constants';

import { toggle } from './helpers';
import type { SettingEntry } from './types';

export const LANGUAGE_SERVER_ENTRIES: SettingEntry[] = [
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
