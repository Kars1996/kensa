import { useCallback } from 'react';

import { useSetting } from '@/hooks/use-setting';
import { isMac } from '@/lib/platform';

import { SHORTCUT_PRESETS, SHORTCUTS } from '@/constants';

export type ShortcutId = keyof typeof SHORTCUTS;

const SYMBOLS: Record<string, [string, string]> = {
  mod: ['⌘', 'Ctrl'],
  ctrl: ['⌃', 'Ctrl'],
  alt: ['⌥', 'Alt'],
  shift: ['⇧', 'Shift'],
  slash: ['?', '?'],
  up: ['↑', 'Up'],
  down: ['↓', 'Down'],
  left: ['←', 'Left'],
  right: ['→', 'Right'],
  space: ['Space', 'Space'],
  enter: ['↵', 'Enter']
};

/** A key combination such as `mod+shift+o` as the text a person reads on this system. */
export function keysLabel(keys: string) {
  const parts = keys.split('+').map((part) => {
    const symbol = SYMBOLS[part];
    return symbol ? symbol[isMac ? 0 : 1] : part.length === 1 ? part.toUpperCase() : part;
  });
  return isMac ? parts.join('') : parts.join(' ');
}

/** The combination a key press makes, in the form the hotkey library reads. `null` for a bare modifier. */
export function keysFromEvent(event: KeyboardEvent) {
  const key = event.key.toLowerCase();
  if (['control', 'meta', 'shift', 'alt'].includes(key)) return null;
  const names: Record<string, string> = {
    arrowup: 'up',
    arrowdown: 'down',
    arrowleft: 'left',
    arrowright: 'right',
    ' ': 'space'
  };
  const parts = [];
  if (isMac ? event.metaKey : event.ctrlKey) parts.push('mod');
  if (event.altKey) parts.push('alt');
  if (event.shiftKey) parts.push('shift');
  parts.push(names[key] ?? key);
  return parts.join('+');
}

/** Each shortcut's keys and label, with the user's own choices applied over the defaults. */
export function useShortcuts() {
  const [overrides] = useSetting('shortcutOverrides');
  const [preset] = useSetting('shortcutPreset');
  const keys = useCallback(
    (id: ShortcutId): string => overrides[id] ?? SHORTCUT_PRESETS[preset][id] ?? SHORTCUTS[id].keys,
    [overrides, preset]
  );
  const label = useCallback(
    (id: ShortcutId): string => {
      const custom = overrides[id] ?? SHORTCUT_PRESETS[preset][id];
      return custom ? keysLabel(custom) : isMac ? SHORTCUTS[id].mac : SHORTCUTS[id].other;
    },
    [overrides, preset]
  );
  return { keys, label, overrides, preset };
}
