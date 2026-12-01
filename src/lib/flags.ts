import type { FileCategory, FlagRule } from '@/constants/flags';

/** One changed file of a patch with how many lines moved. */
export type FileChange = { path: string; added: number; removed: number };

/** A rule that matched, and the files that made it match. */
export type Flag = { rule: FlagRule; files: string[] };

const cache = new Map<string, RegExp>();

/** A glob as a regular expression. `**` crosses folders, `*` stays in one. No slash means any folder. */
function globToRegExp(pattern: string) {
  const known = cache.get(pattern);
  if (known) return known;
  let source = '';
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === '*') {
      if (pattern[index + 1] === '*') {
        index += 1;
        if (pattern[index + 1] === '/') {
          index += 1;
          source += '(?:.*/)?';
        } else {
          source += '.*';
        }
      } else {
        source += '[^/]*';
      }
    } else if (char === '?') {
      source += '[^/]';
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  const anywhere = pattern.includes('/') ? '' : '(?:.*/)?';
  const regexp = new RegExp(`^${anywhere}${source}$`);
  cache.set(pattern, regexp);
  return regexp;
}

export function matchesAny(patterns: string[], path: string) {
  return patterns.some(
    (pattern) => pattern.trim() !== '' && globToRegExp(pattern.trim()).test(path)
  );
}

/** The files of a unified patch and their line counts. A plain scan, much cheaper than a full parse. */
export function summarizePatch(patch: string): FileChange[] {
  const files: FileChange[] = [];
  let current: FileChange | null = null;
  let inHunk = false;
  for (const line of patch.split('\n')) {
    if (line.startsWith('diff --git ')) {
      const name = line.slice(line.lastIndexOf(' b/') + 3);
      current = { path: name, added: 0, removed: 0 };
      files.push(current);
      inHunk = false;
    } else if (line.startsWith('@@')) {
      inHunk = true;
    } else if (current && inHunk) {
      if (line.startsWith('+')) current.added += 1;
      else if (line.startsWith('-')) current.removed += 1;
    }
  }
  return files;
}

/** The category a file falls in, if any. The first match wins. */
export function categoryOf(categories: FileCategory[], path: string) {
  return categories.find((category) => matchesAny(category.patterns, path)) ?? null;
}

/** The kinds of lines the header counts: real changes, or one of the four categories. */
export type StatKind = 'changes' | FileCategory['id'];

/** The kind a file counts as. A file in no category is a real change. */
export function statKind(categories: FileCategory[], path: string): StatKind {
  return categoryOf(categories, path)?.id ?? 'changes';
}

/** The rules a change trips. Large-change rules skip tests, dependencies and generated files. */
export function evaluateFlags(
  rules: FlagRule[],
  categories: FileCategory[],
  files: FileChange[]
): Flag[] {
  const flags: Flag[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.kind === 'paths') {
      const hit = files.filter((file) => matchesAny(rule.patterns, file.path));
      if (hit.length > 0) flags.push({ rule, files: hit.map((file) => file.path) });
    } else {
      const counted = files.filter((file) => {
        const category = categoryOf(categories, file.path);
        return !category || category.id === 'binaries';
      });
      const lines = counted.reduce((sum, file) => sum + file.added + file.removed, 0);
      if (lines > rule.threshold) flags.push({ rule, files: [] });
    }
  }
  return flags;
}
