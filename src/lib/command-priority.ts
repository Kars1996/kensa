/**
 * Priorities of the command menu. A person sets how much each group and each item counts. This
 * file only imports the ranking file, so a plain Node script can load it.
 *
 * Three signals make the score of an item:
 * 1. Text match quality, when the person types (`scoreItem`).
 * 2. Learned use, which adds to the score (`scoreItem`, see `command-rank.ts`).
 * 3. Explicit priority, which multiplies the result: the group factor times the item factor.
 *
 * With no query, groups are ordered by their priority tier and then by the saved order. A pinned
 * item sorts first in its group.
 */

import { scoreItem, type Learned } from './command-rank.ts';

export const PRIORITIES = ['highest', 'high', 'normal', 'low', 'hidden'] as const;
export type Priority = (typeof PRIORITIES)[number];

/** What a group priority multiplies the score by while typing. Hidden is handled apart. */
export const PRIORITY_FACTOR: Record<Exclude<Priority, 'hidden'>, number> = {
  highest: 2,
  high: 1.4,
  normal: 1,
  low: 0.6
};

export const ITEM_MARKS = ['pin', 'boost', 'lower', 'hide'] as const;
export type ItemMark = (typeof ITEM_MARKS)[number];

/** What an item mark multiplies the score by. A pin counts double while typing. */
export const MARK_FACTOR: Record<Exclude<ItemMark, 'hide'>, number> = {
  pin: 2,
  boost: 1.5,
  lower: 0.6
};

/** Added to a pinned item with no query, so it is above every item that is not pinned. */
export const PIN_BASE = 1000;

/**
 * The groups a person can rank, in the order they start in. The settings page and the menu both
 * read this list, so a group added here shows up in both.
 */
export const RANKED_GROUPS = [
  'this',
  'goTo',
  'requests',
  'issues',
  'repos',
  'focus',
  'actions'
] as const;
export type RankedGroup = (typeof RANKED_GROUPS)[number];

export type ItemSetting = { mark: ItemMark; title: string };

export type PriorityConfig = {
  /** Priority by group id. A group not listed is normal. */
  groups: Record<string, Priority>;
  /** Group ids in the order the person chose. Groups not listed follow in the default order. */
  order: string[];
  /** Marked items by id. The title is kept to show the item in the settings list. */
  items: Record<string, ItemSetting>;
};

export const DEFAULT_PRIORITY: PriorityConfig = { groups: {}, order: [], items: {} };

export type PriorityEntry = { id: string; group: string; title: string; words?: string[] };

export const priorityOf = (config: PriorityConfig, group: string): Priority =>
  config.groups[group] ?? 'normal';

/**
 * Group ids as they are listed with no query: the chosen order first, then priority tiers
 * (highest to low) with the order kept inside a tier, and hidden groups last.
 */
export function orderGroups<T extends string>(ids: readonly T[], config: PriorityConfig): T[] {
  const known = new Set(ids);
  const chosen = config.order.filter((id): id is T => known.has(id as T));
  const base = [...chosen, ...ids.filter((id) => !chosen.includes(id))];
  const tier = (id: string) => PRIORITIES.indexOf(priorityOf(config, id));
  return base
    .map((id, index) => ({ id, index }))
    .sort((a, b) => tier(a.id) - tier(b.id) || a.index - b.index)
    .map((entry) => entry.id);
}

/** Move one group a step up or down in the saved order, and return the whole new order. */
export function moveGroup(
  ids: readonly string[],
  config: PriorityConfig,
  id: string,
  delta: -1 | 1
): string[] {
  const order = [
    ...config.order.filter((item) => ids.includes(item)),
    ...ids.filter((item) => !config.order.includes(item))
  ];
  const from = order.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= order.length) return order;
  [order[from], order[to]] = [order[to], order[from]];
  return order;
}

/**
 * Whether the person asked for a hidden thing: they used a prefix, or typed its exact name. A
 * prefix such as `>` or `#` already names the groups it shows.
 */
export function isRevealed(title: string, query: string, prefix: string): boolean {
  return (
    prefix !== '' || (query.trim() !== '' && query.trim().toLowerCase() === title.toLowerCase())
  );
}

/** Whether the item is hidden by its group or by its own mark, and not asked for. */
export function isHidden(
  entry: PriorityEntry,
  config: PriorityConfig,
  query: string,
  prefix: string
): boolean {
  const hidden =
    priorityOf(config, entry.group) === 'hidden' || config.items[entry.id]?.mark === 'hide';
  return hidden && !isRevealed(entry.title, query, prefix);
}

/**
 * The score of an item. Zero means the item is not shown. With no query it is the learned score
 * with the item mark applied, and a pin goes above all others. While typing it is the match and
 * learned score times the group factor and the item factor.
 */
export function priorityScore(
  query: string,
  entry: PriorityEntry,
  config: PriorityConfig,
  learned: Learned,
  prefix: string,
  now: number
): number {
  if (isHidden(entry, config, query, prefix)) return 0;
  const base = scoreItem(query, entry, learned, prefix, now);
  if (base <= 0) return 0;
  const mark = config.items[entry.id]?.mark;
  const markFactor = mark && mark !== 'hide' ? MARK_FACTOR[mark] : 1;
  if (query.trim() === '') {
    // No group factor here: the group order already puts the groups apart.
    return mark === 'pin' ? PIN_BASE + base : base * markFactor;
  }
  const group = priorityOf(config, entry.group);
  const groupFactor = group === 'hidden' ? 1 : PRIORITY_FACTOR[group];
  return base * groupFactor * markFactor;
}

/**
 * Items that show, best first. With no query the groups come in their order and each group by
 * score. While typing the best score is first, whatever the group.
 */
export function rankEntries<T extends PriorityEntry>(
  entries: T[],
  query: string,
  config: PriorityConfig,
  learned: Learned,
  prefix: string,
  now: number
): T[] {
  const typing = query.trim() !== '';
  const groups = orderGroups([...new Set(entries.map((entry) => entry.group))], config);
  return entries
    .map((entry, index) => ({
      entry,
      index,
      rank: groups.indexOf(entry.group),
      score: priorityScore(query, entry, config, learned, prefix, now)
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => (typing ? 0 : a.rank - b.rank) || b.score - a.score || a.index - b.index)
    .map((item) => item.entry);
}

/** Set a mark on an item, or clear it when it is the same mark again. */
export function toggleMark(
  config: PriorityConfig,
  id: string,
  title: string,
  mark: ItemMark
): PriorityConfig {
  const items = { ...config.items };
  if (items[id]?.mark === mark) delete items[id];
  else items[id] = { mark, title };
  return { ...config, items };
}
