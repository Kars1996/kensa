import { useSyncExternalStore } from 'react';

import type { AgentPromptSubject } from '@/lib/agent-prompt';

type State = { open: boolean; subject: AgentPromptSubject | null };

let state: State = { open: false, subject: null };
const listeners = new Set<() => void>();

const set = (next: State) => {
  state = next;
  listeners.forEach((listener) => listener());
};

/** Open the "copy as a prompt" preview for a request, from anywhere. */
export const openAgentPrompt = (subject: AgentPromptSubject) => set({ open: true, subject });
export const closeAgentPrompt = () => set({ ...state, open: false });

export function useAgentPromptState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}
