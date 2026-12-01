import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/** The modifier keys of a click. A `MouseEvent` or a `React.MouseEvent` fits. */
export type ClickModifiers = { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean };

type Options = {
  /** Turn the shortcuts (Ctrl/Cmd+A, Esc) on or off. On by default. */
  shortcuts?: boolean;
};

/** Text fields, dialogs and menus keep Ctrl+A and Esc for themselves. */
function ownsKeys(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest('input, textarea, select, [role="dialog"], [role="menu"], [role="listbox"]') !==
      null
  );
}

/**
 * Selecting rows of a list with the mouse, the way a file manager does.
 *
 * - A plain click is not handled: `select` returns `false` and the row does its own action.
 * - Ctrl or Cmd click adds the row, or takes it out, and it becomes the anchor.
 * - Shift click selects every row between the anchor and the clicked row, in the order of `keys`.
 *   The range replaces the selection. With Ctrl or Cmd as well, it is added to the selection.
 *   The anchor stays, so the next Shift click moves the end of the range.
 * - Ctrl or Cmd with A selects every row, and Esc clears.
 *
 * `keys` is the visible order. Rows that leave the list leave the selection.
 */
export function useRangeSelection<K extends string | number>(
  keys: readonly K[],
  options: Options = {}
) {
  const { shortcuts = true } = options;
  const [picked, setPicked] = useState<ReadonlySet<K>>(() => new Set());
  const anchor = useRef<K | null>(null);
  const order = useRef(keys);
  useEffect(() => {
    order.current = keys;
  }, [keys]);

  // A row that is gone from the list is not selected, whatever the state still holds.
  const selected = useMemo(() => {
    const present = new Set(keys);
    const kept = [...picked].filter((key) => present.has(key));
    return kept.length === picked.size ? picked : new Set(kept);
  }, [keys, picked]);

  const clear = useCallback(() => {
    setPicked((current) => (current.size === 0 ? current : new Set()));
    anchor.current = null;
  }, []);

  const toggle = useCallback((key: K) => {
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
    anchor.current = key;
  }, []);

  const selectAll = useCallback(() => {
    setPicked(new Set(order.current));
  }, []);

  const selectRange = useCallback((key: K, add: boolean) => {
    const list = order.current;
    const to = list.indexOf(key);
    if (to < 0) return;
    // With no anchor, the range starts at the first row, as a file manager does.
    const found = anchor.current === null ? -1 : list.indexOf(anchor.current);
    const from = found < 0 ? 0 : found;
    const range = list.slice(Math.min(from, to), Math.max(from, to) + 1);
    setPicked((current) => new Set(add ? [...current, ...range] : range));
    if (found < 0) anchor.current = list[0] ?? key;
  }, []);

  /**
   * Handle a click on a row. Returns `true` when it was a selection click, so the row skips its
   * own action. Pass `force` for a click on a checkbox: it toggles without a modifier.
   */
  const select = useCallback(
    (key: K, event: ClickModifiers, force = false) => {
      if (event.shiftKey) {
        selectRange(key, event.ctrlKey || event.metaKey);
        return true;
      }
      if (event.ctrlKey || event.metaKey || force) {
        toggle(key);
        return true;
      }
      return false;
    },
    [selectRange, toggle]
  );

  useEffect(() => {
    if (!shortcuts) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (ownsKeys(event.target)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
        if (order.current.length === 0) return;
        event.preventDefault();
        selectAll();
      } else if (event.key === 'Escape') {
        clear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcuts, selectAll, clear]);

  const isSelected = useCallback((key: K) => selected.has(key), [selected]);
  // In list order, so a bulk action runs top to bottom.
  const items = useMemo(() => keys.filter((key) => selected.has(key)), [keys, selected]);

  return { selected, items, count: selected.size, isSelected, select, toggle, selectAll, clear };
}
