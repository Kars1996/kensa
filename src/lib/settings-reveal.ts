import { reducedMotionNow } from '@/lib/display';

const FLASH_MS = 1800;
const TRIES = 40;
const TRY_MS = 50;

const FOCUSABLE =
  'input:not([type=hidden]):not(:disabled), textarea:not(:disabled), select:not(:disabled), [role=switch], [role=combobox], [role=radio][aria-checked=true], button:not(:disabled)';

/**
 * Scroll to the row of a setting, light it up, and put the keyboard on its control. A page may
 * still be loading, so this looks for the row for a moment. It returns a function that stops it.
 */
export function revealSetting(anchor: string): () => void {
  let tries = 0;
  let look: ReturnType<typeof setTimeout> | undefined;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let lit: Element | null = null;
  const find = () => {
    const row = document.querySelector(`[data-setting-id="${CSS.escape(anchor)}"]`);
    if (!row) {
      if (++tries < TRIES) look = setTimeout(find, TRY_MS);
      return;
    }
    const calm = reducedMotionNow();
    row.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    row.removeAttribute('data-flash');
    // Reading the layout makes the animation start again when the same row is shown twice.
    void (row as HTMLElement).offsetWidth;
    row.setAttribute('data-flash', '');
    lit = row;
    const control = row.matches(FOCUSABLE) ? row : row.querySelector(FOCUSABLE);
    (control as HTMLElement | null)?.focus({ preventScroll: true });
    settle = setTimeout(() => row.removeAttribute('data-flash'), FLASH_MS);
  };
  find();
  return () => {
    clearTimeout(look);
    clearTimeout(settle);
    lit?.removeAttribute('data-flash');
  };
}
