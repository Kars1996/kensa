/**
 * Fuzzy search for the settings. This file has no imports, so a plain Node script can load it.
 * A query is split on spaces and every word must match. A word matches the start of a word best,
 * then any part of a word, then its letters in order ("dtheme" finds "diff theme").
 */

export type Range = [start: number, end: number];

export type Searchable = {
  id: string;
  title: string;
  hint?: string;
  keywords: string[];
  /** Words from the page the setting lives on. They count a little. */
  page?: string;
};

export type Hit<T> = {
  item: T;
  score: number;
  /** Where the words matched in the title, for highlighting. */
  titleRanges: Range[];
  hintRanges: Range[];
};

/** Lower case, without accents, so "Rosé" is found by "rose". Length stays the same. */
export function fold(text: string): string {
  return text
    .replace(/[À-ɏ]/g, (char) => {
      const plain = char.normalize('NFD').charAt(0);
      return plain.length === 1 ? plain : char;
    })
    .toLowerCase();
}

export const tokenize = (query: string): string[] =>
  fold(query)
    .split(/[\s,]+/)
    .filter(Boolean);

const isWordStart = (text: string, index: number) =>
  index === 0 || /[^a-z0-9]/.test(text.charAt(index - 1));

/** The matched characters of `word` found as an ordered run of letters in `text`, or null. */
function subsequence(text: string, word: string): number[] | null {
  if (word.length < 3) return null;
  const found: number[] = [];
  let from = 0;
  for (const char of word) {
    const at = text.indexOf(char, from);
    if (at < 0) return null;
    // Letters spread over a long text are noise, so each one must sit near the last.
    if (found.length > 0 && at - (found.at(-1) ?? 0) > 12) return null;
    found.push(at);
    from = at + 1;
  }
  return found;
}

type Match = { score: number; ranges: Range[] };

/** How well one word matches one text. Zero is no match. */
function matchWord(text: string, word: string, loose = true): Match {
  let best = -1;
  let at = text.indexOf(word);
  while (at >= 0) {
    if (isWordStart(text, at)) {
      best = at;
      break;
    }
    if (best < 0) best = at;
    at = text.indexOf(word, at + 1);
  }
  if (best >= 0) {
    const start = isWordStart(text, best);
    // A whole word beats the start of a word, which beats the middle of one.
    const whole = start && !/[a-z0-9]/.test(text.charAt(best + word.length));
    return { score: whole ? 4 : start ? 3 : 2, ranges: [[best, best + word.length]] };
  }
  const letters = loose ? subsequence(text, word) : null;
  if (letters) return { score: 1, ranges: letters.map((index): Range => [index, index + 1]) };
  return { score: 0, ranges: [] };
}

/** Join touching ranges, so a highlight is one mark and not many. */
export function mergeRanges(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const range of sorted) {
    const last = out.at(-1);
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else out.push([range[0], range[1]]);
  }
  return out;
}

const WEIGHT = { title: 6, keyword: 3, hint: 1.5, page: 1 };

export function scoreItem(item: Searchable, words: string[]): Omit<Hit<Searchable>, 'item'> | null {
  const title = fold(item.title);
  const hint = fold(item.hint ?? '');
  const page = fold(item.page ?? '');
  const keywords = item.keywords.map(fold);
  let total = 0;
  const titleRanges: Range[] = [];
  const hintRanges: Range[] = [];
  for (const word of words) {
    const inTitle = matchWord(title, word);
    const inHint = matchWord(hint, word, false);
    const inPage = matchWord(page, word, false);
    let inKeyword = 0;
    for (const keyword of keywords) inKeyword = Math.max(inKeyword, matchWord(keyword, word).score);
    const score = Math.max(
      inTitle.score * WEIGHT.title,
      inKeyword * WEIGHT.keyword,
      inHint.score * WEIGHT.hint,
      inPage.score * WEIGHT.page
    );
    if (score === 0) return null;
    total += score;
    if (inTitle.score > 0) titleRanges.push(...inTitle.ranges);
    if (inHint.score > 1) hintRanges.push(...inHint.ranges);
  }
  // A title that starts with what was typed comes first.
  if (title.startsWith(words.join(' '))) total += 10;
  return {
    score: total,
    titleRanges: mergeRanges(titleRanges),
    hintRanges: mergeRanges(hintRanges)
  };
}

/** The best matches for a query, best first. An empty query finds nothing. */
export function searchItems<T extends Searchable>(items: T[], query: string, limit = 20): Hit<T>[] {
  const words = tokenize(query);
  if (words.length === 0) return [];
  const hits: Hit<T>[] = [];
  for (const item of items) {
    const result = scoreItem(item, words);
    if (result) hits.push({ item, ...result });
  }
  // Equal scores keep the order of the list, which follows the settings pages.
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Cut a text into plain and marked pieces, for rendering a highlight. */
export function splitByRanges(
  text: string,
  ranges: Range[]
): Array<{ text: string; mark: boolean }> {
  const parts: Array<{ text: string; mark: boolean }> = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start > at) parts.push({ text: text.slice(at, start), mark: false });
    parts.push({ text: text.slice(start, end), mark: true });
    at = end;
  }
  if (at < text.length) parts.push({ text: text.slice(at), mark: false });
  return parts;
}
