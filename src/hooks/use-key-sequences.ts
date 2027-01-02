import { useEffect, useRef } from 'react';

import { pressKey } from '@/lib/key-steps';
import { keysFromEvent, useShortcuts, type ShortcutId } from '@/lib/shortcuts';

/** How long the first key waits for the second. */
const WAIT_MS = 1200;
const TEXT_FIELD =
  'input, textarea, select, [contenteditable="true"], [data-slot="select-content"]';
const LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"], [data-recording-keys]';

/**
 * Runs shortcuts of two presses, such as G then I. An action that is left out does nothing now.
 * The second key is kept from the page, so it never also runs the shortcut it has on its own.
 */
export function useKeySequences(actions: Partial<Record<ShortcutId, (() => void) | undefined>>) {
  const { keys } = useShortcuts();
  const latest = useRef({ actions, keys });
  useEffect(() => {
    latest.current = { actions, keys };
  });
  useEffect(() => {
    let waiting: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const forget = () => {
      clearTimeout(timer);
      waiting = null;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      // The path reaches into the shadow root of a diff, where the target alone would not.
      const target = event.composedPath()[0];
      const typing = target instanceof Element && target.closest(TEXT_FIELD) !== null;
      if (event.defaultPrevented || event.isComposing || typing || document.querySelector(LAYER)) {
        forget();
        return;
      }
      const press = keysFromEvent(event);
      if (!press) return;
      const current = latest.current;
      const bindings = (Object.keys(current.actions) as ShortcutId[])
        .filter((id) => current.actions[id])
        .map((id) => ({ id, keys: current.keys(id) }));
      const outcome = pressKey(bindings, waiting, press);
      forget();
      if (!outcome) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if ('run' in outcome) {
        current.actions[outcome.run]?.();
      } else {
        waiting = outcome.wait;
        timer = setTimeout(forget, WAIT_MS);
      }
    };
    // The capture phase on the window runs before the shortcuts of the page.
    window.addEventListener('keydown', onKey, true);
    return () => {
      forget();
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);
}
