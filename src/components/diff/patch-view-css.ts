import { type LineNote } from '@/components/diff/file-section';

// Match the Kōbō tokens. The renderer sets these variables itself, so !important wins.
export const UNSAFE_CSS = `
* {
  --diffs-bg: #161615 !important;
  --diffs-bg-context: #161615 !important;
  --diffs-bg-separator: #1a1a19 !important;
  --diffs-fg: #d9d7d1 !important;
  --diffs-fg-number: #55534e !important;
  --diffs-addition-base: #5cc98a !important;
  --diffs-deletion-base: #f28b9b !important;
  --diffs-modified-base: #6ea8f7 !important;
  --diffs-font-family: var(--user-mono, 'Geist Mono Variable', ui-monospace, monospace) !important;
}
/* The rows that fold unchanged lines: one flat colour from edge to edge, no rounded corners. */
[data-separator],
[data-separator-wrapper],
[data-separator-content],
[data-expand-button],
[data-expand-up],
[data-expand-down],
[data-expand-both] {
  background-color: #1a1a19 !important;
  border-radius: 0 !important;
  border: 0 !important;
}
[data-separator='line-info'] {
  height: 28px;
  margin-block: 0 !important;
}
[data-separator-content] {
  font-family: 'Geist Variable', system-ui, sans-serif;
  font-size: 12px;
  color: #85837d;
  transition: color 120ms;
}
[data-expand-index] [data-separator-content]:hover {
  color: #d9d7d1;
  text-decoration: none;
}
[data-expand-button] {
  color: #85837d;
  transition:
    color 120ms,
    background-color 120ms;
}
[data-expand-button]:hover {
  color: #f2f1ee;
  background-color: #262624 !important;
}
`;

// The same rules for the light theme: each dark colour swapped for its light counterpart.
const LIGHT_SWAPS: Array<[string, string]> = [
  ['#161615', '#ffffff'],
  ['#1a1a19', '#f4f3ef'],
  ['#d9d7d1', '#2b2a27'],
  ['#55534e', '#b0aea8'],
  ['#5cc98a', '#1a8f50'],
  ['#f28b9b', '#c93a52'],
  ['#6ea8f7', '#2867cc'],
  ['#262624', '#e9e8e3'],
  ['#f2f1ee', '#141413']
];

export const UNSAFE_CSS_LIGHT = LIGHT_SWAPS.reduce(
  (css, [dark, light]) => css.replaceAll(dark, light),
  UNSAFE_CSS
);

// Any other theme brings its own colours, so only the layout rules stay and the colours come from it.
const THEMED_FONT = `* {
  --diffs-font-family: var(--user-mono, 'Geist Mono Variable', ui-monospace, monospace) !important;
}
`;

export const UNSAFE_CSS_THEMED = (
  THEMED_FONT + UNSAFE_CSS.slice(UNSAFE_CSS.indexOf('/* The rows that fold'))
)
  .replaceAll('#1a1a19', 'var(--diffs-bg-separator)')
  .replaceAll('#262624', 'var(--diffs-bg-separator)')
  .replaceAll('#85837d', 'var(--diffs-fg-number)')
  .replaceAll('#d9d7d1', 'var(--diffs-fg)')
  .replaceAll('#f2f1ee', 'var(--diffs-fg)');

/** CSS that tints the lines a comment covers, on the side it was written on. */
export function markedLinesCss(notes: LineNote[]): string {
  const selectors: string[] = [];
  for (const note of notes) {
    if (!note.markLines) continue;
    const first = Math.min(note.rangeStart ?? note.lineNumber, note.lineNumber);
    for (let line = first; line <= note.lineNumber; line += 1) {
      const at = `[data-line='${line}']`;
      selectors.push(
        note.side === 'additions'
          ? `[data-line-type='change-addition']${at}, [data-additions] [data-line-type='context']${at}, [data-unified] [data-line-type='context']${at}`
          : `[data-line-type='change-deletion']${at}, [data-deletions] [data-line-type='context']${at}`
      );
    }
  }
  if (selectors.length === 0) return '';
  return `${selectors.join(', ')} { box-shadow: inset 2px 0 0 #6ea8f7; background-image: linear-gradient(rgba(110, 168, 247, 0.12), rgba(110, 168, 247, 0.12)); }
`;
}
