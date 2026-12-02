const EVENT = 'kensa:request-review';

/**
 * Open the "Request review" picker of the request on screen. The command menu calls it. The
 * button in the request header listens, because it owns the picker.
 */
export function openRequestReview() {
  window.dispatchEvent(new Event(EVENT));
}

/** Listen for `openRequestReview`. Returns the function that stops listening. */
export function onRequestReview(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
