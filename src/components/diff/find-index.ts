import { patchOfFile } from './patch-stats';

export type FindSide = 'additions' | 'deletions';

/** One line of a patch that a search can match: its file, side and number in that side. */
export type FindLine = { file: string; side: FindSide; line: number; text: string };

export type FindMatch = {
  file: string;
  side: FindSide;
  line: number;
  /** Where the match starts in the line, and how long it is. */
  start: number;
  length: number;
  /** The place of the match in the whole list. */
  index: number;
};

export type FindOptions = {
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
};

// Stops a one-letter search in a huge diff from building a list nobody can step through.
export const MAX_MATCHES = 5000;

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/**
 * The lines of each file's patch text, with their numbers. A context line counts on the new
 * side only, so it is found once. Reading the patch means files that are folded or not drawn yet
 * can still be searched.
 */
export function buildFindIndex(patch: string | undefined, names: string[]): FindLine[] {
  if (!patch) return [];
  const lines: FindLine[] = [];
  for (const file of names) {
    const part = patchOfFile(patch, file);
    if (!part) continue;
    let oldLine = 0;
    let newLine = 0;
    let inHunk = false;
    for (const raw of part.split('\n')) {
      const text = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
      const hunk = HUNK.exec(text);
      if (hunk) {
        oldLine = Number(hunk[1]);
        newLine = Number(hunk[2]);
        inHunk = true;
        continue;
      }
      if (!inHunk || text.startsWith('\\')) continue;
      const mark = text[0];
      if (mark === '+') {
        lines.push({ file, side: 'additions', line: newLine, text: text.slice(1) });
        newLine += 1;
      } else if (mark === '-') {
        lines.push({ file, side: 'deletions', line: oldLine, text: text.slice(1) });
        oldLine += 1;
      } else if (mark === ' ') {
        lines.push({ file, side: 'additions', line: newLine, text: text.slice(1) });
        oldLine += 1;
        newLine += 1;
      }
    }
  }
  return lines;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The pattern a search stands for, or `null` for an empty or invalid one. */
export function compileFind({ query, matchCase, wholeWord, regex }: FindOptions): RegExp | null {
  if (!query) return null;
  let source = regex ? query : escape(query);
  if (wholeWord) source = `(?<![\\w])(?:${source})(?![\\w])`;
  try {
    const pattern = new RegExp(source, matchCase ? 'g' : 'gi');
    // A pattern that matches nothing at all would loop on empty hits.
    return pattern.test('') && regex ? null : pattern;
  } catch {
    return null;
  }
}

/** Every match in the lines, in file order, up to `MAX_MATCHES`. `capped` is true when cut. */
export function findMatches(
  lines: FindLine[],
  pattern: RegExp | null,
  files: Set<string> | null
): { matches: FindMatch[]; capped: boolean } {
  const matches: FindMatch[] = [];
  if (!pattern) return { matches, capped: false };
  for (const entry of lines) {
    if (files && !files.has(entry.file)) continue;
    pattern.lastIndex = 0;
    let hit = pattern.exec(entry.text);
    while (hit) {
      if (hit[0].length === 0) {
        pattern.lastIndex += 1;
      } else {
        if (matches.length >= MAX_MATCHES) return { matches, capped: true };
        matches.push({
          file: entry.file,
          side: entry.side,
          line: entry.line,
          start: hit.index,
          length: hit[0].length,
          index: matches.length
        });
      }
      hit = pattern.exec(entry.text);
    }
  }
  return { matches, capped: false };
}
