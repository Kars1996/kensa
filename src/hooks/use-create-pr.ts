import { useSyncExternalStore } from 'react';

export type CreatePrRequest = {
  repoId: number;
  /** The branch to open the request from. The checked out branch when absent. */
  source?: string;
  /** A work item to link, as when the request is made from an issue. */
  workItemId?: number;
};

type State = { open: boolean; request: CreatePrRequest | null };

let state: State = { open: false, request: null };
const listeners = new Set<() => void>();

const set = (next: State) => {
  state = next;
  listeners.forEach((listener) => listener());
};

/** Ask for the create pull request dialog from anywhere: the toolbar, a push result, ⌘K, a branch menu. */
export const openCreatePr = (request: CreatePrRequest) => set({ open: true, request });
export const closeCreatePr = () => set({ ...state, open: false });

export function useCreatePrState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}
