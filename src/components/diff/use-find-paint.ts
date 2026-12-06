import { useEffect, type RefObject } from 'react';

import {
  clearFileHighlights,
  drawnLines,
  rangeOfMatch,
  setFileHighlights,
  shadowOf
} from './find-highlight';
import type { FindMatch } from './find-index';
import { useFindShare } from './use-diff-find';

// How long to wait for a diff to draw before giving up on a match.
const REVEAL_FRAMES = 240;
// Frames to keep the match centred after it shows, while diffs above it settle.
const SETTLE_FRAMES = 10;

type Params = {
  /** Names the file in the highlight registry. */
  anchor: string;
  name: string;
  section: RefObject<HTMLElement | null>;
  open: boolean;
  /** `true` once the diff of the file is drawn. */
  ready: boolean;
  openFile: () => void;
};

/**
 * Paint the matches of one file and scroll to the current one. A file that is folded opens, and
 * a file that is not drawn yet is scrolled near, which draws it.
 */
export function useFindPaint({ anchor, name, section, open, ready, openFile }: Params) {
  const share = useFindShare();
  const mine = share?.byFile.get(name);
  const current = share?.current?.file === name ? share.current : null;
  const token = share?.token;

  // Paint every match of the file that is drawn, and again when the diff redraws its lines.
  useEffect(() => {
    if (!mine || !open || !ready) {
      clearFileHighlights(anchor);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let observer: MutationObserver | undefined;
    let frame = 0;
    const paint = () => {
      const root = shadowOf(section.current);
      if (!root) return false;
      const lines = drawnLines(root);
      const ranges: Range[] = [];
      const top: Range[] = [];
      for (const match of mine) {
        const range = rangeOfMatch(lines, match);
        if (!range) continue;
        if (match === current) top.push(range);
        else ranges.push(range);
      }
      setFileHighlights(anchor, ranges, top);
      return true;
    };
    const attach = () => {
      const root = shadowOf(section.current);
      if (!root || !paint()) {
        // The diff may not have drawn its lines yet.
        if (frame < REVEAL_FRAMES) frame = requestAnimationFrame(attach);
        return;
      }
      observer = new MutationObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(paint, 120);
      });
      observer.observe(root, { childList: true, subtree: true });
    };
    attach();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      observer?.disconnect();
      clearFileHighlights(anchor);
    };
  }, [anchor, mine, current, open, ready, section]);

  // Scroll the current match into the middle of the view.
  useEffect(() => {
    if (!current) return;
    if (!open) {
      openFile();
      return;
    }
    const scroller = document.getElementById('diff-scroll');
    const box = section.current;
    if (!box) return;
    let frame = 0;
    let waited = 0;
    let settled = 0;
    let stopped = false;
    const stop = () => {
      stopped = true;
    };
    scroller?.addEventListener('wheel', stop, { once: true, passive: true });
    scroller?.addEventListener('pointerdown', stop, { once: true });
    // A file that is not drawn is far away. Bring it near so that it draws.
    if (scroller && !shadowOf(box)) {
      scroller.scrollTop += box.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    }
    const centre = (match: FindMatch) => {
      const root = shadowOf(box);
      if (!root) return false;
      const range = rangeOfMatch(drawnLines(root), match);
      if (!range) return false;
      const rect = range.getBoundingClientRect();
      if (scroller) {
        const view = scroller.getBoundingClientRect();
        scroller.scrollTop += rect.top - view.top - scroller.clientHeight / 2;
        // A long line scrolls sideways inside the file, so bring the match across too.
        const scrollable = range.startContainer.parentElement?.closest('[data-code]');
        if (scrollable && (rect.left < view.left || rect.right > view.right)) {
          scrollable.scrollLeft += rect.left - view.left - view.width / 3;
        }
      } else {
        range.startContainer.parentElement?.scrollIntoView({ block: 'center' });
      }
      return true;
    };
    const tick = () => {
      if (stopped) return;
      if (centre(current)) {
        settled += 1;
        if (settled >= SETTLE_FRAMES) return;
      } else {
        waited += 1;
        if (waited >= REVEAL_FRAMES) return;
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      scroller?.removeEventListener('wheel', stop);
      scroller?.removeEventListener('pointerdown', stop);
    };
  }, [current, token, open, section, openFile]);
}
