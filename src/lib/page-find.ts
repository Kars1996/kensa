const ALL = 'kensa-page-find';
const CURRENT = 'kensa-page-find-current';

/** The rules that paint the matches of the page find. They go into `globals.css`. */
export const PAGE_FIND_CSS = `
::highlight(${ALL}) { background-color: rgba(242, 180, 107, 0.38); color: inherit; }
::highlight(${CURRENT}) { background-color: #f2b46b; color: #0c0c0b; }
`;

// Stops a one-letter search on a long page from building a list nobody can step through.
export const MAX_PAGE_MATCHES = 2000;

const SKIPPED = 'script, style, noscript, textarea, input, [hidden], [aria-hidden="true"]';

type HighlightApi = {
  highlights?: { set: (name: string, value: unknown) => void; delete: (name: string) => void };
};

/** Every match of the pattern in the text of the page, in reading order. */
export function findPageRanges(
  root: Element,
  pattern: RegExp | null
): { ranges: Range[]; capped: boolean } {
  const ranges: Range[] = [];
  if (!pattern) return { ranges, capped: false };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement?.closest(SKIPPED) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    pattern.lastIndex = 0;
    let hit = pattern.exec(text);
    while (hit) {
      if (hit[0].length === 0) {
        pattern.lastIndex += 1;
      } else {
        if (ranges.length >= MAX_PAGE_MATCHES) return { ranges, capped: true };
        const range = document.createRange();
        range.setStart(node, hit.index);
        range.setEnd(node, hit.index + hit[0].length);
        ranges.push(range);
      }
      hit = pattern.exec(text);
    }
  }
  return { ranges, capped: false };
}

/** Paint the matches. The current one paints over the others. */
export function paintPageFind(ranges: Range[], current: Range | null) {
  const registry = (CSS as unknown as HighlightApi).highlights;
  if (!registry || typeof Highlight === 'undefined') return;
  if (ranges.length === 0) {
    registry.delete(ALL);
    registry.delete(CURRENT);
    return;
  }
  registry.set(ALL, new Highlight(...ranges));
  const top = new Highlight(...(current ? [current] : []));
  top.priority = 1;
  registry.set(CURRENT, top);
}

export function clearPageFind() {
  paintPageFind([], null);
}
