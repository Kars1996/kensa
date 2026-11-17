// How long to keep the target in place while diffs above it render and change height.
const SETTLE_MS = 700;

/**
 * Scroll the diff area so a file's header sits at the top, and keep it there.
 * Diffs above the file may not be drawn yet, so their height is a guess. They render as the
 * scroll arrives and shift the file. This checks the position on every frame for a moment
 * and corrects it. Any wheel or click from the user stops it.
 */
export function scrollToFile(id: string) {
  const scroller = document.getElementById('diff-scroll');
  if (!scroller) return;
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
  };
  scroller.addEventListener('wheel', cancel, { once: true, passive: true });
  scroller.addEventListener('pointerdown', cancel, { once: true });
  const started = performance.now();

  const align = () => {
    if (cancelled) return;
    const target = document.getElementById(id);
    if (target) {
      const offset = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      if (Math.abs(offset) > 1) scroller.scrollTop += offset;
    }
    if (performance.now() - started < SETTLE_MS) {
      requestAnimationFrame(align);
    } else {
      scroller.removeEventListener('wheel', cancel);
      scroller.removeEventListener('pointerdown', cancel);
    }
  };
  align();
}
