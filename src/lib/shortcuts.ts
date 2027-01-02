import { useCallback } from 'react';

import { useSetting } from '@/hooks/use-setting';
import { keysClash, stepsOf } from '@/lib/key-steps';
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
  enter: ['↵', 'Enter'],
  comma: [',', ','],
  equal: ['=', '='],
  minus: ['-', '-']
};

/** Keys the hotkey library reads by name, because the character would split or confuse its text. */
const KEY_NAMES: Record<string, string> = {
  arrowup: 'up',
  arrowdown: 'down',
  arrowleft: 'left',
  arrowright: 'right',
  ' ': 'space',
  ',': 'comma',
  '=': 'equal',
  '+': 'equal',
  '-': 'minus'
};

/** Whether a key press is the web view's print shortcut: Ctrl or Cmd with P, and no Shift or Alt. */
export function isPrintKey(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>
) {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.shiftKey &&
    !event.altKey &&
    event.key.toLowerCase() === 'p'
  );
}

function pressLabel(keys: string) {
  const parts = keys.split('+').map((part) => {
    const symbol = SYMBOLS[part];
    return symbol ? symbol[isMac ? 0 : 1] : part.length === 1 ? part.toUpperCase() : part;
  });
  return isMac ? parts.join('') : parts.join(' ');
}

/** Keys such as `mod+shift+o` or `g>i` as the text a person reads on this system. */
export const keysLabel = (keys: string) => stepsOf(keys).map(pressLabel).join(' then ');

/** Whether the shortcut is two presses by default, so a new one is recorded as two as well. */
export const isSequence = (id: ShortcutId) => stepsOf(SHORTCUTS[id].keys).length > 1;

/** The combination a key press makes, in the form the hotkey library reads. `null` for a bare modifier. */
export function keysFromEvent(event: KeyboardEvent) {
  const key = event.key.toLowerCase();
  if (['control', 'meta', 'shift', 'alt'].includes(key)) return null;
  const parts = [];
  if (isMac ? event.metaKey : event.ctrlKey) parts.push('mod');
  if (event.altKey) parts.push('alt');
  if (event.shiftKey) parts.push('shift');
  parts.push(KEY_NAMES[key] ?? key);
  return parts.join('+');
}

export type ShortcutScope = 'global' | 'repo' | 'review' | 'issues';

const REPO_SHORTCUTS: ShortcutId[] = [
  'createPullRequest',
  'push',
  'pull',
  'focusCommit',
  'goHistory',
  'goBranches',
  'goPreview'
];
const REVIEW_SHORTCUTS: ShortcutId[] = [
  'openFiles',
  'openBranch',
  'openPipeline',
  'goOverview',
  'goGuide',
  'goCommits',
  'goPipeline',
  'goConflicts',
  'openWeb',
  'checkOut',
  'filesPanel',
  'approve',
  'refreshRequest',
  'nextFile',
  'prevFile',
  'toggleViewed',
  'commentOnFile',
  'toggleWhitespace',
  'findInDiff',
  'cycleLineCount'
];

/** Where a shortcut works. Two shortcuts may share a key when they work on different screens. */
export function shortcutScope(id: ShortcutId): ShortcutScope {
  if (id.startsWith('issue')) return 'issues';
  if (REPO_SHORTCUTS.includes(id)) return 'repo';
  if (REVIEW_SHORTCUTS.includes(id)) return 'review';
  return 'global';
}

/** The shortcuts that share a key with `id` on a screen they both work on. */
export function conflictsOf(
  id: ShortcutId,
  ids: ShortcutId[],
  keysOf: (id: ShortcutId) => string
): ShortcutId[] {
  const mine = shortcutScope(id);
  return ids.filter((other) => {
    if (other === id || !keysClash(keysOf(other), keysOf(id))) return false;
    const theirs = shortcutScope(other);
    return mine === 'global' || theirs === 'global' || mine === theirs;
  });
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
