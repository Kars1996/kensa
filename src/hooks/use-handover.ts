import { useSyncExternalStore } from 'react';

import type { HandoverSubject } from '@/lib/handover';

type State = { open: boolean; subject: HandoverSubject | null };

let state: State = { open: false, subject: null };
const listeners = new Set<() => void>();

const set = (next: State) => {
  state = next;
  listeners.forEach((listener) => listener());
};

/** Open the handover note for a request, an issue or a local branch, from anywhere. */
export const openHandover = (subject: HandoverSubject) => set({ open: true, subject });
export const closeHandover = () => set({ ...state, open: false });

export function useHandoverState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}
