// The menu and the threads are far apart in the tree, so they talk through small signals.

type Listener = (threadId: string | null) => void;

const listeners = new Set<Listener>();
let last: string | null = null;

/** Called by a thread when the pointer or focus is on it, so "Judge this comment" knows which. */
export const noteJudgeTarget = (threadId: string) => {
  last = threadId;
};

/** Ask for every open thread to be judged. */
export function requestJudgeAll() {
  listeners.forEach((listener) => listener(null));
}

/** Ask for one thread to be judged. */
export function requestJudgeThread(threadId: string) {
  listeners.forEach((listener) => listener(threadId));
}

/** Judge the thread the user touched last. `false` when there is none. */
export function requestJudgeLast(): boolean {
  if (!last) return false;
  requestJudgeThread(last);
  return true;
}

/** Listen for judge requests. Returns the function that stops listening. */
export function onJudgeRequest(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
