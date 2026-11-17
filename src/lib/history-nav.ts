import { useSyncExternalStore } from 'react';

import type { RouterHistory } from '@tanstack/react-router';

type NavState = { canBack: boolean; canForward: boolean };

let state: NavState = { canBack: false, canForward: false };
let maxIndex = 0;
const listeners = new Set<() => void>();

/**
 * Follow the router history. The history API cannot say if a forward entry exists,
 * so this keeps the highest index reached. A push drops every forward entry.
 */
export function trackHistory(history: RouterHistory) {
  const update = (index: number, pushed: boolean) => {
    maxIndex = pushed ? index : Math.max(maxIndex, index);
    const next = { canBack: index > 0, canForward: index < maxIndex };
    if (next.canBack === state.canBack && next.canForward === state.canForward) return;
    state = next;
    listeners.forEach((listener) => listener());
  };
  const start = history.location.state.__TSR_index;
  maxIndex = start;
  update(start, true);
  return history.subscribe(({ location, action }) =>
    update(location.state.__TSR_index, action.type === 'PUSH')
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether back and forward can move. Use it to disable the buttons. */
export function useHistoryNav() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state
  );
}
