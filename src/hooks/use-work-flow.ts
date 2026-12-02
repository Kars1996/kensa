import { useSyncExternalStore } from 'react';

import type { WorkTarget } from '@/lib/work-flow-model';

type State = { open: boolean; target: WorkTarget | null };

let state: State = { open: false, target: null };
const listeners = new Set<() => void>();

const set = (next: State) => {
  state = next;
  listeners.forEach((listener) => listener());
};

/** Start "work on this" from anywhere: a request page, an issue, a row menu or the command menu. */
export const openWorkFlow = (target: WorkTarget) => set({ open: true, target });
export const closeWorkFlow = () => set({ ...state, open: false });

export function useWorkFlowState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}
