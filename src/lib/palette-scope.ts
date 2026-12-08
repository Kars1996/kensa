/**
 * Scopes of the command menu. This file has no imports, so a plain Node script can load it.
 * A menu opened with the settings key, or a search that starts with "," "/" "s " or "settings ", looks
 * at settings only.
 */

export type PaletteScope = 'all' | 'settings';

const PREFIX = /^(?:[,/]\s*|s\s+|settings\s+)/i;

/** Split what was typed into a scope and the search words. A scope prefix is cut off. */
export function parseScope(raw: string): { scoped: boolean; rest: string } {
  const match = PREFIX.exec(raw);
  return match ? { scoped: true, rest: raw.slice(match[0].length) } : { scoped: false, rest: raw };
}

export type StepBackState = {
  /** A list of options for one setting is open. */
  choiceOpen: boolean;
  scope: PaletteScope;
  /** `typed` when the person typed the prefix, `opened` when a key opened the menu in the scope. */
  scopeOrigin: 'typed' | 'opened';
};

export type StepBack = 'leave-choice' | 'leave-scope' | 'close';

/** What Escape does: go back one level, and close the menu only when there is no level left. */
export function stepBack({ choiceOpen, scope, scopeOrigin }: StepBackState): StepBack {
  if (choiceOpen) return 'leave-choice';
  if (scope === 'settings' && scopeOrigin === 'typed') return 'leave-scope';
  return 'close';
}
