import { useSyncExternalStore } from 'react';

import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';

export type UpdateState = {
  phase: 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'error';
  version?: string;
  notes?: string;
  /** 0 to 1 while downloading. */
  progress: number;
  error?: string;
  /** Set by the dev toolbar to try the prompt without a real update. */
  preview?: boolean;
};

let state: UpdateState = { phase: 'idle', progress: 0 };
let pending: Update | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<UpdateState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export function useUpdateState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}

/** Ask the release feed whether a newer version exists. `skipped` is a version the user turned down. */
export async function checkForUpdates(skipped = '') {
  if (state.phase === 'checking' || state.phase === 'downloading') return;
  set({ phase: 'checking', error: undefined });
  try {
    const update = await check();
    if (!update || update.version === skipped) {
      set({ phase: 'current', version: undefined, notes: undefined });
      pending = null;
      return;
    }
    pending = update;
    set({ phase: 'available', version: update.version, notes: update.body ?? '', progress: 0 });
  } catch (error) {
    set({ phase: 'error', error: error instanceof Error ? error.message : String(error) });
  }
}

/** Download the update, install it, and restart into it. */
export async function installUpdate() {
  if (state.preview) {
    // A rehearsal: fill the bar, then stop where a restart would be.
    set({ phase: 'downloading', progress: 0 });
    for (let step = 1; step <= 20; step += 1) {
      await new Promise((resolve) => setTimeout(resolve, 90));
      set({ progress: step / 20 });
    }
    set({ phase: 'ready' });
    return;
  }
  if (!pending) return;
  let total = 0;
  let received = 0;
  set({ phase: 'downloading', progress: 0 });
  try {
    await pending.downloadAndInstall((event) => {
      if (event.event === 'Started') total = event.data.contentLength ?? 0;
      if (event.event === 'Progress') {
        received += event.data.chunkLength;
        if (total > 0) set({ progress: Math.min(1, received / total) });
      }
      if (event.event === 'Finished') set({ progress: 1 });
    });
    set({ phase: 'ready' });
    await relaunch();
  } catch (error) {
    set({ phase: 'error', error: error instanceof Error ? error.message : String(error) });
  }
}

/** Close the prompt without installing. */
export function dismissUpdate() {
  set({ phase: 'idle', preview: false });
}

/** For the dev toolbar: show the prompt with made-up release notes. */
export function previewUpdate() {
  set({
    phase: 'available',
    preview: true,
    version: '9.9.9',
    progress: 0,
    notes:
      'Open images and SVGs with a before and after slider.\nUpdates install themselves from now on.\nFixes a crash on deleted files.'
  });
}
