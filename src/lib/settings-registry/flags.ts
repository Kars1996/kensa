import { COPY } from '@/constants';

import { action } from './helpers';
import type { SettingEntry } from './types';

const categories = COPY.settings.categories;
const flags = COPY.settings.flags;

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

export const FLAG_ENTRIES: SettingEntry[] = [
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
  ...categoryEntries
];
