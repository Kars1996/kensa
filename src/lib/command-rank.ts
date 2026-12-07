/**
 * Search and learned ranking of the command menu. This file has no imports, so a plain Node
 * script can load it. Learned data stays on this machine: a pick adds to a score that fades with
 * time, so what a person uses often and lately comes first.
 */

export type Range = [start: number, end: number];
export type Match = { score: number; ranges: Range[] };

const isBoundary = (text: string, index: number) =>
  index === 0 || !/[a-z0-9]/i.test(text[index - 1]);

function toRanges(indices: number[]): Range[] {
  const ranges: Range[] = [];
  for (const index of indices) {
    const last = ranges[ranges.length - 1];
    if (last && last[1] === index) last[1] = index + 1;
    else ranges.push([index, index + 1]);
  }
  return ranges;
}

/**
 * Match a query against a text. A run of the query inside the text scores highest, and more at
 * the start of a word. Otherwise the letters must appear in order. `null` means no match.
 */
export function fuzzyMatch(query: string, text: string): Match | null {
  const needle = query.trim().toLowerCase();
  if (needle === '') return { score: 0, ranges: [] };
  const hay = text.toLowerCase();
  const at = hay.indexOf(needle);
  if (at >= 0) {
    // Prefer a hit at a word start, then the earliest one, then the shortest text.
    let best = at;
    for (let from = at; from >= 0; from = hay.indexOf(needle, from + 1)) {
      if (isBoundary(hay, from)) {
        best = from;
        break;
      }
    }
    const score =
      100 +
      (best === 0 ? 40 : isBoundary(hay, best) ? 20 : 0) -
      Math.min(best, 30) * 0.5 -
      Math.min(hay.length - needle.length, 40) * 0.2;
    return { score, ranges: [[best, best + needle.length]] };
  }
  if (needle.length < 2) return null;
  const indices: number[] = [];
  let score = 40;
  let cursor = 0;
  for (const char of needle) {
    if (char === ' ') continue;
    // Take a word start when one is near, else the next hit.
    let found = -1;
    for (let i = cursor; i < hay.length; i += 1) {
      if (hay[i] !== char) continue;
      if (found < 0) found = i;
      if (isBoundary(hay, i)) {
        found = i;
        break;
      }
      if (i - found > 6) break;
    }
    if (found < 0) return null;
    if (indices.length > 0) {
      const gap = found - indices[indices.length - 1] - 1;
      score += gap === 0 ? 3 : -Math.min(gap, 10) * 1.5;
    }
    if (isBoundary(hay, found)) score += 5;
    indices.push(found);
    cursor = found + 1;
  }
  return { score, ranges: toRanges(indices) };
}

/** The best match of a query over a title and some extra words. Extra words count less. */
export function bestMatch(query: string, title: string, words: string[] = []): Match | null {
  let best = fuzzyMatch(query, title);
  for (const word of words) {
    const match = fuzzyMatch(query, word);
    if (!match) continue;
    const weighted = { score: match.score * 0.6, ranges: [] as Range[] };
    if (!best || weighted.score > best.score) best = weighted;
  }
  return best;
}

export type PalettePrefix = '>' | '#' | '!' | '@' | '?';

const PREFIXES = new Set(['>', '#', '!', '@', '?']);

/** Split what was typed into a prefix character and the words after it. */
export function parsePrefix(raw: string): { prefix: PalettePrefix | null; rest: string } {
  const text = raw.trimStart();
  if (text !== '' && PREFIXES.has(text[0])) {
    return { prefix: text[0] as PalettePrefix, rest: text.slice(1).trimStart() };
  }
  return { prefix: null, rest: raw };
}

/** The time now in milliseconds. A named function, so a component can take the time in a handler. */
export function clock(): number {
  return Date.now();
}

/** One learned entry: a score that grows with each pick, and when it was last updated. */
export type LearnedEntry = { s: number; t: number };
export type Learned = Record<string, LearnedEntry>;

export const HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 300;
const MIN_KEPT = 0.05;
const MAX_BOOST = 60;

/** The score of an entry now. It halves every two weeks. */
export function decayed(entry: LearnedEntry | undefined, now: number): number {
  if (!entry) return 0;
  return entry.s * 0.5 ** (Math.max(0, now - entry.t) / HALF_LIFE_MS);
}

const prefixKey = (prefix: string, id: string) => `${prefix}|${id}`;

/**
 * Note that a person picked an item. The item counts overall, and again for the prefix it was
 * found with. Old and weak entries are dropped, so the data stays small.
 */
export function recordPick(learned: Learned, id: string, prefix: string, now: number): Learned {
  const next: Learned = { ...learned };
  const keys = prefix === '' ? [id] : [id, prefixKey(prefix, id)];
  for (const key of keys) next[key] = { s: decayed(next[key], now) + 1, t: now };
  const live = Object.entries(next)
    .map(([key, entry]) => [key, decayed(entry, now)] as const)
    .filter(([, score]) => score >= MIN_KEPT)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_ENTRIES);
  return Object.fromEntries(live.map(([key]) => [key, next[key]]));
}

/** How much to add to the score of an item: overall use, plus use under this prefix. */
export function boostOf(learned: Learned, id: string, prefix: string, now: number): number {
  const overall = 12 * Math.log2(1 + decayed(learned[id], now));
  const under = prefix === '' ? 0 : 8 * Math.log2(1 + decayed(learned[prefixKey(prefix, id)], now));
  return Math.min(MAX_BOOST, overall + under);
}

export type Rankable = { id: string; title: string; words?: string[] };

/**
 * The score of an item for a query. Zero hides the item. With no query every item scores one
 * plus its boost, so the ones used most come first.
 */
export function scoreItem(
  query: string,
  item: Rankable,
  learned: Learned,
  prefix: string,
  now: number
): number {
  const boost = boostOf(learned, item.id, prefix, now);
  if (query.trim() === '') return 1 + boost;
  const match = bestMatch(query, item.title, item.words);
  if (!match) return 0;
  // A strong match stays ahead of a weak one that was used often.
  return match.score + boost * 0.5;
}

/** Items that match, best first. Items with the same score keep their order. */
export function rankItems<T extends Rankable>(
  items: T[],
  query: string,
  learned: Learned,
  prefix: string,
  now: number
): T[] {
  return items
    .map((item, index) => ({ item, index, score: scoreItem(query, item, learned, prefix, now) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.item);
}

/** Keep the most recent picks, newest first, each once. */
export function pushRecentPick(list: string[], id: string, max = 8): string[] {
  return [id, ...list.filter((item) => item !== id)].slice(0, max);
}
