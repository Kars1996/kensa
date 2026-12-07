import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
  type PointerEvent
} from 'react';

import { useSetting } from '@/hooks/use-setting';
import { useShell } from '@/lib/shell-context';

/** How long the pointer rests on the edge before the sidebar opens. */
const INTENT_DELAY = 120;
/** How long the pointer may be outside before the sidebar closes. A diagonal move stays inside it. */
const GRACE_DELAY = 280;
/** A menu, a dialog or a popover that is open anywhere on the page. */
const POPUP_SELECTOR =
  '[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"], [data-popup-open]';

function popupOpen() {
  return document.querySelector(POPUP_SELECTOR) !== null;
}

/**
 * Peek at the hidden sidebar. Pointing at the left edge slides the sidebar over the page, and
 * it closes again when the pointer leaves, on Escape and after a click on a page link.
 *
 * Spread `edge` on the hot zone and `region` on the sidebar.
 */
export function useSidebarPeek() {
  const { sidebarCollapsed, sidebarDragging } = useShell();
  const [enabled] = useSetting('sidebarPeek');
  const [peek, setPeek] = useState(false);
  const timer = useRef<number>(0);
  const region = useRef<HTMLElement | null>(null);
  const active = enabled && sidebarCollapsed;
  const shown = peek && active;

  const clear = useCallback(() => window.clearTimeout(timer.current), []);
  const close = useCallback(() => {
    clear();
    setPeek(false);
    // A focused row would stay focused behind the closed sidebar.
    if (region.current?.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  }, [clear]);
  /** Close after the grace delay. While a menu is open the sidebar stays and the check repeats. */
  const closeSoon = useCallback(() => {
    clear();
    const attempt = () => {
      if (popupOpen()) timer.current = window.setTimeout(attempt, GRACE_DELAY);
      else setPeek(false);
    };
    timer.current = window.setTimeout(attempt, GRACE_DELAY);
  }, [clear]);

  useEffect(() => clear, [clear]);
  useEffect(() => {
    if (!active) clear();
  }, [active, clear]);
  // Expanding the sidebar or turning the setting off ends a peek that is still open.
  if (!active && peek) setPeek(false);

  // Escape closes the peek. The key still reaches a menu that is open, so one press ends one thing.
  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || popupOpen()) return;
      close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown, close]);

  const edge = {
    onPointerEnter: (event: PointerEvent) => {
      // A pressed button means a drag, such as a selection or a resize, and not a wish to peek.
      if (!active || sidebarDragging || event.buttons !== 0) return;
      clear();
      timer.current = window.setTimeout(() => {
        if (!popupOpen()) setPeek(true);
      }, INTENT_DELAY);
    },
    onPointerLeave: clear
  };

  const props = {
    ref: (node: HTMLElement | null) => {
      region.current = node;
    },
    'data-peek': shown || undefined,
    // The sidebar is slid in with `translate`, so the animation is a transform only.
    style: shown ? { translate: '0' } : undefined,
    onPointerEnter: () => {
      if (shown) clear();
    },
    onPointerLeave: () => {
      if (shown) closeSoon();
    },
    onClick: (event: MouseEvent) => {
      // The link has navigated by now. Close on the next turn so the click is not cut short.
      if (shown && (event.target as HTMLElement).closest('a[href]')) window.setTimeout(close, 0);
    },
    // Tab into the hidden sidebar shows it, so a keyboard user can reach it.
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (active && event.target.matches(':focus-visible')) {
        clear();
        setPeek(true);
      }
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (!shown) return;
      const next = event.relatedTarget as Node | null;
      if (!next || !event.currentTarget.contains(next)) closeSoon();
    }
  };

  return { shown, active, edge, props };
}
