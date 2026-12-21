const EVENT = 'kensa:issue-kind-request';

/** Ask the issues list to open its type picker for the selected issues. The command menu calls it. */
export function requestKindChange() {
  window.dispatchEvent(new Event(EVENT));
}

/** Listen for `requestKindChange`. Returns the function that stops listening. */
export function onKindRequest(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
