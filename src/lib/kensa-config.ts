import { parse, stringify } from 'yaml';

import type { FileCategory, FileCategoryId, FlagRule, FlagSeverity } from '@/constants/flags';

const SEVERITIES: FlagSeverity[] = ['review', 'block', 'heads-up'];
const CATEGORY_IDS: FileCategoryId[] = ['tests', 'dependencies', 'generated', 'binaries'];

export type KensaConfig = { rules: FlagRule[]; categories: FileCategory[] };

const strings = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

/**
 * Read a `.kensa.yml`. It lists flag rules and file categories:
 *
 *   flags:
 *     - name: Auth and sessions
 *       severity: review
 *       paths: [src/auth/**]
 *     - name: Large change
 *       severity: heads-up
 *       large: 400
 *   categories:
 *     tests: ['**\/*.test.*']
 *
 * A mistake throws an Error that says where, so the user can fix the file.
 */
export function parseKensaConfig(text: string): KensaConfig {
  const data: unknown = parse(text);
  if (typeof data !== 'object' || data === null) throw new Error('The file is empty.');
  const root = data as { flags?: unknown; categories?: unknown };
  const rules: FlagRule[] = [];
  if (root.flags !== undefined) {
    if (!Array.isArray(root.flags)) throw new Error('"flags" must be a list.');
    root.flags.forEach((entry: unknown, index) => {
      const where = `flags[${index + 1}]`;
      if (typeof entry !== 'object' || entry === null)
        throw new Error(`${where} must be a mapping.`);
      const item = entry as Record<string, unknown>;
      if (typeof item.name !== 'string' || item.name.trim() === '') {
        throw new Error(`${where} needs a name.`);
      }
      const severity = (item.severity ?? 'review') as FlagSeverity;
      if (!SEVERITIES.includes(severity)) {
        throw new Error(`${where} severity must be one of ${SEVERITIES.join(', ')}.`);
      }
      const paths = strings(item.paths);
      const large = typeof item.large === 'number' ? item.large : null;
      if (paths.length === 0 && large === null) {
        throw new Error(`${where} needs "paths" or "large".`);
      }
      rules.push({
        id: crypto.randomUUID(),
        name: item.name.trim(),
        severity,
        kind: large !== null && paths.length === 0 ? 'large' : 'paths',
        patterns: paths,
        threshold: large ?? 400,
        enabled: item.enabled !== false
      });
    });
  }
  const categories: FileCategory[] = [];
  if (root.categories !== undefined) {
    if (typeof root.categories !== 'object' || root.categories === null) {
      throw new Error('"categories" must be a mapping.');
    }
    for (const [id, patterns] of Object.entries(root.categories)) {
      if (!CATEGORY_IDS.includes(id as FileCategoryId)) {
        throw new Error(`Unknown category "${id}". Use ${CATEGORY_IDS.join(', ')}.`);
      }
      categories.push({ id: id as FileCategoryId, patterns: strings(patterns) });
    }
  }
  return { rules, categories };
}

/** The current rules and categories as a `.kensa.yml` that can be shared or committed. */
export function exportKensaConfig(rules: FlagRule[], categories: FileCategory[]) {
  return stringify({
    flags: rules.map((rule) => ({
      name: rule.name,
      severity: rule.severity,
      ...(rule.kind === 'large' ? { large: rule.threshold } : { paths: rule.patterns }),
      ...(rule.enabled ? {} : { enabled: false })
    })),
    categories: Object.fromEntries(categories.map((category) => [category.id, category.patterns]))
  });
}
