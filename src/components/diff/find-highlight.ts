import type { FindMatch, FindSide } from './find-index';

const ALL = 'kensa-find';
const CURRENT = 'kensa-find-current';

/** The rules that paint the matches. They go into each diff, which draws inside a shadow tree. */
export const FIND_CSS = `
::highlight(${ALL}) { background-color: rgba(242, 180, 107, 0.38); color: inherit; }
::highlight(${CURRENT}) { background-color: #f2b46b; color: #0c0c0b; }
`;

const all = new Map<string, Range[]>();
const current = new Map<string, Range[]>();

type HighlightApi = {
  highlights?: { set: (name: string, value: unknown) => void; delete: (name: string) => void };
};

function publish() {
  const registry = (CSS as unknown as HighlightApi).highlights;
  if (!registry || typeof Highlight === 'undefined') return;
  const flat = (map: Map<string, Range[]>) => [...map.values()].flat();
  if (all.size === 0) {
    registry.delete(ALL);
    registry.delete(CURRENT);
    return;
  }
  registry.set(ALL, new Highlight(...flat(all)));
  const top = new Highlight(...flat(current));
  // The current match paints over the others.
  top.priority = 1;
  registry.set(CURRENT, top);
}

/** Replace the painted ranges of one file. */
export function setFileHighlights(key: string, ranges: Range[], currentRanges: Range[]) {
  if (ranges.length === 0) all.delete(key);
  else all.set(key, ranges);
  if (currentRanges.length === 0) current.delete(key);
  else current.set(key, currentRanges);
  publish();
}

export function clearFileHighlights(key: string) {
  setFileHighlights(key, [], []);
}

/** The shadow tree a diff draws in. It exists after the diff has rendered. */
export function shadowOf(section: HTMLElement | null) {
  return section?.querySelector('diffs-container')?.shadowRoot ?? null;
}

function sideOfElement(element: Element): FindSide {
  if (element.closest('[data-deletions]')) return 'deletions';
  if (element.closest('[data-additions]')) return 'additions';
  return element.getAttribute('data-line-type') === 'change-deletion' ? 'deletions' : 'additions';
}

/** The drawn code lines of a diff, by side and line number. */
export function drawnLines(root: ShadowRoot) {
  const lines = new Map<string, HTMLElement>();
  for (const element of root.querySelectorAll<HTMLElement>('[data-line][data-line-type]')) {
    if (element.hasAttribute('data-line-annotation')) continue;
    const key = `${sideOfElement(element)}:${element.getAttribute('data-line')}`;
    // A context line draws in both columns of a split diff. Its new side is the one searched.
    if (!lines.has(key)) lines.set(key, element);
  }
  return lines;
}

/** A range over the match, or `null` when the line is not drawn or its text differs. */
export function rangeOfMatch(
  lines: Map<string, HTMLElement>,
  match: Pick<FindMatch, 'side' | 'line' | 'start' | 'length'>
): Range | null {
  const element = lines.get(`${match.side}:${match.line}`);
  if (!element) return null;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const total = (element.textContent ?? '').replace(/\n$/, '').length;
  // Anything drawn before the code, such as a +/- mark, moves the offsets.
  const from = match.start;
  const to = from + match.length;
  if (to > total) return null;
  let seen = 0;
  let startNode: Text | null = null;
  let startAt = 0;
  const range = document.createRange();
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const end = seen + node.data.length;
    if (!startNode && from < end) {
      startNode = node;
      startAt = from - seen;
    }
    if (startNode && to <= end) {
      range.setStart(startNode, startAt);
      range.setEnd(node, to - seen);
      return range;
    }
    seen = end;
  }
  return null;
}
