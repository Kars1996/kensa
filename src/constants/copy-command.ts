import type { ItemMark, Priority, RankedGroup } from '@/lib/command-priority';

/** Words for the command menu priorities: the settings section and the hints in the menu. */
export const COMMAND_COPY = {
  groupNames: {
    this: 'On this page',
    goTo: 'Go to',
    requests: 'Merge requests',
    issues: 'Issues',
    repos: 'Repositories',
    focus: 'Focus',
    actions: 'Actions'
  } satisfies Record<RankedGroup, string>,
  priorities: {
    highest: 'Highest',
    high: 'High',
    normal: 'Normal',
    low: 'Low',
    hidden: 'Hidden'
  } satisfies Record<Priority, string>,
  marks: {
    pin: 'Pinned',
    boost: 'Raised',
    lower: 'Lowered',
    hide: 'Hidden'
  } satisfies Record<ItemMark, string>,
  /** Short verbs for the keys in the menu footer. */
  keys: { pin: 'pin', boost: 'raise', lower: 'lower', hide: 'hide' } satisfies Record<
    ItemMark,
    string
  >,
  marked: (mark: ItemMark | null, title: string) =>
    mark === null
      ? `${title}: back to normal`
      : `${title}: ${COMMAND_COPY.marks[mark].toLowerCase()}`,
  settings: {
    group: 'Command menu',
    groupHint:
      'Choose what comes first in the command menu. A change shows at once, even in an open menu.',
    groupsTitle: 'Groups',
    groupsHint:
      'With no search, groups are listed by priority and then in this order. When you type, the priority multiplies how well an item matches. Hidden groups show only when you type an exact name or use a prefix such as > or #.',
    priorityLabel: (group: string) => `Priority of ${group}`,
    moveUp: (group: string) => `Move ${group} up`,
    moveDown: (group: string) => `Move ${group} down`,
    itemsTitle: 'Pinned and hidden items',
    itemsHint: (pin: string, boost: string, lower: string, hide: string) =>
      `Set these from the command menu: ${pin} pins the selected item, ${boost} raises it, ${lower} lowers it and ${hide} hides it.`,
    itemsKeywords: ['pin', 'pinned', 'hidden', 'hide', 'item', 'boost', 'lower'],
    itemsNone: 'No item is marked yet.',
    undo: 'Undo',
    undoItem: (title: string) => `Undo the mark on ${title}`,
    resetTitle: 'Reset priorities',
    resetHint: 'Put every group and item back to normal and restore the group order.',
    resetButton: 'Reset to defaults',
    resetDone: 'Command menu priorities reset'
  }
};
