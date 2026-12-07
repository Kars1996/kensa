/**
 * Paged history. The list holds a window of pages, and lanes must continue across the page
 * edges. A page is laid out from the lanes the page before it ended with, so those lanes are kept
 * per page start, a few hundred bytes each. A page that was dropped from memory and read again gets
 * the same lanes. Pure, so node can test it.
 */
import {
  emptyLayout,
  layoutPage,
  type LayoutCommit,
  type LayoutRow,
  type LayoutState
} from './graph-layout.ts';

/** Commits per page, the same as the Rust default. */
export const PAGE_SIZE = 200;
/** Pages kept in memory. The rest are read again when scrolled back to. */
export const MAX_PAGES = 12;

/** The lanes at the start of a page, and the commit that page starts with. */
type Checkpoint = { sha: string; state: LayoutState };
export type Checkpoints = Map<number, Checkpoint>;

export type Window<T extends LayoutCommit> = {
  commits: T[];
  /** `null` for a flat list, and for a window whose start lanes are unknown. */
  rows: Array<LayoutRow | null>;
  /** The window starts after the top, and nothing is known of the lanes there. */
  stale: boolean;
};

/**
 * Lay out the loaded pages. `skips` holds the offset each page starts at, in order. With `flat`
 * no lanes are drawn, because hidden commits would make the lines lie.
 */
export function layoutWindow<T extends LayoutCommit>(
  checkpoints: Checkpoints,
  skips: number[],
  pages: T[][],
  flat: boolean
): Window<T> {
  const commits = pages.flat();
  if (flat) return { commits, rows: commits.map(() => null), stale: false };
  let state = emptyLayout();
  let stale = false;
  const rows: Array<LayoutRow | null> = [];
  pages.forEach((page, index) => {
    const skip = skips[index];
    const first = page[0]?.sha;
    if (index === 0 && skip > 0) {
      // The window starts below the top. The lanes there come from when the pages above were read.
      const known = checkpoints.get(skip);
      if (known && known.sha === first) state = known.state;
      else stale = true;
    }
    if (first) checkpoints.set(skip, { sha: first, state });
    const laid = layoutPage(state, page);
    state = laid.state;
    rows.push(...(stale ? page.map(() => null) : laid.rows));
  });
  return { commits, rows, stale };
}
