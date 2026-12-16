import { useSyncExternalStore } from 'react';

import type { StatKind } from '@/lib/flags';

/** What the line count in a request header counts. */
export type StatView = 'implementation' | 'total' | 'tests';

// Kept for the session only. A request keeps the view it was left in until the app closes.
const views = new Map<string, StatView>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The view of one request. It starts on the implementation. */
export function useStatView(key: string) {
  return useSyncExternalStore(
    subscribe,
    () => views.get(key) ?? 'implementation',
    () => 'implementation' as const
  );
}

export function setStatView(key: string, view: StatView) {
  views.set(key, view);
  listeners.forEach((listener) => listener());
}

/**
 * The views a click goes through. Implementation comes first, then the total, then tests when
 * the request has any. With only implementation files there is nothing to switch.
 */
export function statViewOrder(has: { tests: boolean; other: boolean }): StatView[] {
  if (!has.tests && !has.other) return ['implementation'];
  return has.tests ? ['implementation', 'total', 'tests'] : ['implementation', 'total'];
}

/** The view after `current`. A view that is not in the order starts it over. */
export function nextStatView(current: StatView, order: StatView[]): StatView {
  const at = order.indexOf(current);
  return order[(at + 1) % order.length] ?? 'implementation';
}

/** `true` when a file of this kind counts in the view. */
export function isInStatView(view: StatView, kind: StatKind) {
  if (view === 'total') return true;
  return view === 'tests' ? kind === 'tests' : kind === 'changes';
}
