import { useSyncExternalStore } from 'react';

import type { StatusCategory } from '@/lib/bindings.gen';

export type CreateIssueRequest = {
  /** The group the plus was pressed in. The new issue is moved there once it exists. */
  category?: StatusCategory;
  /** The exact state of a board column. It wins over the first state of the category. */
  state?: string;
  instanceId?: number;
  project?: string;
};

type State = { open: boolean; request: CreateIssueRequest };

let state: State = { open: false, request: {} };
const listeners = new Set<() => void>();

const set = (next: State) => {
  state = next;
  listeners.forEach((listener) => listener());
};

/** Ask for the create dialog from anywhere: a key, a menu, a group header. */
export const openCreateIssue = (request: CreateIssueRequest = {}) => set({ open: true, request });
export const closeCreateIssue = () => set({ ...state, open: false });

export function useCreateIssueState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}
