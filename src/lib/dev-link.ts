/**
 * A way for a screen to ask the dev toolbar to open on one of its tabs, such as the network log.
 * The toolbar may not be mounted yet, so the request waits here until it reads it.
 */

export type DevTab = 'network' | 'logs';

const EVENT = 'kensa:dev-tab';
let pending: DevTab | null = null;

/** Ask the dev toolbar to open on `tab`. A release build has no toolbar, so this does nothing there. */
export function openDevTab(tab: DevTab) {
  if (!import.meta.env.DEV) return;
  pending = tab;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: tab }));
}

/** The tab a screen asked for before the toolbar was ready. Reading it clears it. */
export function takePendingDevTab(): DevTab | null {
  const tab = pending;
  pending = null;
  return tab;
}

/** Listen for requests. Returns the function that stops listening. */
export function onDevTab(listener: (tab: DevTab) => void) {
  const handler = (event: Event) => {
    pending = null;
    listener((event as CustomEvent<DevTab>).detail);
  };
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
