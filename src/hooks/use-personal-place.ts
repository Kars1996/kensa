import { useEffect, useSyncExternalStore } from 'react';

import { placeScope, scopeId, type Place, type ScopeRef } from '@/lib/personal-model';

/**
 * Where the user is, for the pieces that act on "here": the T key, and the two commands of the
 * command menu. A page with a notes card registers its place while it is open. The newest
 * registration wins, and a page that closes takes its own away.
 */
export type CurrentPlace = {
  place: Place;
  /** The places that relate to it, so a new item can be kept on any of them. */
  refs: ScopeRef[];
  /** A readable name for the dialog, such as `!12` or `feat/login`. */
  label: string;
  /** The local repo of a branch place. */
  repoId?: number;
};

let current: CurrentPlace | null = null;
const listeners = new Set<() => void>();

const same = (a: CurrentPlace | null, b: CurrentPlace | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    scopeId(placeScope(a.place)) === scopeId(placeScope(b.place)) &&
    a.label === b.label &&
    a.repoId === b.repoId &&
    a.refs.map(scopeId).join(',') === b.refs.map(scopeId).join(','));

function set(next: CurrentPlace | null) {
  if (same(current, next)) return;
  current = next;
  listeners.forEach((listener) => listener());
}

/** Register the place of the page while it is on screen. */
export function useRegisterPlace(next: CurrentPlace | null) {
  const id = next
    ? `${scopeId(placeScope(next.place))}|${next.label}|${next.repoId ?? ''}|${next.refs.map(scopeId).join(',')}`
    : '';
  useEffect(() => {
    if (!next) return;
    set(next);
    return () => {
      // Only clear it when it is still ours: a newer page may have taken over already.
      if (current && same(current, next)) set(null);
    };
    // `id` stands for the value of `next`, so a new object with the same content does not re-run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
}

export function usePlace(): CurrentPlace | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current
  );
}

// The quick add dialog, opened from a key or the command menu.

export type QuickAddState = { open: boolean; kind: 'todo' | 'note' };
let quick: QuickAddState = { open: false, kind: 'todo' };
const quickListeners = new Set<() => void>();
const setQuick = (next: QuickAddState) => {
  quick = next;
  quickListeners.forEach((listener) => listener());
};

export const openQuickAdd = (kind: 'todo' | 'note') => setQuick({ open: true, kind });
export const closeQuickAdd = () => setQuick({ ...quick, open: false });

export function useQuickAdd() {
  return useSyncExternalStore(
    (listener) => {
      quickListeners.add(listener);
      return () => quickListeners.delete(listener);
    },
    () => quick
  );
}
