import type { ReactNode } from 'react';

import { FaArrowDown, FaArrowUp, FaThumbtack } from 'react-icons/fa';

import { Highlighted } from '@/components/global/highlighted';
import { CommandItem, CommandShortcut } from '@/components/ui/command';
import type { ItemMark, RankedGroup } from '@/lib/command-priority';
import { bestMatch } from '@/lib/command-rank';

import { COMMAND_COPY } from '@/constants';

/** The groups a person can rank, and the ones that only show for a prefix. */
export type EntryGroup = RankedGroup | 'people' | 'personRequests' | 'help';

/** One thing the menu can show or run. The id is stable, so what was learned about it lasts. */
export type Entry = {
  id: string;
  group: EntryGroup;
  title: string;
  icon: ReactNode;
  /** Extra words that match a search, such as a project name. */
  words?: string[];
  /** Mono text before the title, such as a request number. */
  lead?: string;
  /** Quiet text after the title. */
  trail?: string;
  shortcut?: string;
  /** One line shown under the list while the item is selected. */
  preview?: string;
  /** Keep the menu open after the pick, for an item that changes the search. */
  keepOpen?: boolean;
  onSelect: () => void;
};

/** The groups each kind of search shows. `all` is a search with no prefix. */
export const SHOWN: Record<string, EntryGroup[]> = {
  all: ['this', 'goTo', 'requests', 'issues', 'repos', 'focus', 'actions'],
  '>': ['this', 'actions', 'focus'],
  '#': ['requests', 'issues'],
  '!': ['requests', 'issues'],
  '@': ['people', 'personRequests'],
  '?': ['help']
};

type Props = {
  entry: Entry;
  /** The words searched for, to mark the letters that matched. */
  query: string;
  /** The value cmdk tracks. It differs from the id for an item shown twice. */
  value?: string;
  onPick: (entry: Entry) => void;
  /** The mark the person put on this item, shown as a small icon. */
  mark?: ItemMark;
};

/** A row of the menu: icon, title with the matched letters marked, and the hints at the right. */
export function EntryRow({ entry, query, value, onPick, mark }: Props) {
  const ranges = query.trim() === '' ? [] : (bestMatch(query, entry.title)?.ranges ?? []);
  return (
    <CommandItem
      value={value ?? entry.id}
      keywords={[entry.title, ...(entry.words ?? [])]}
      onSelect={() => onPick(entry)}
    >
      {entry.icon}
      {entry.lead && <span className='font-mono text-xs text-foreground-subtle'>{entry.lead}</span>}
      <span className='min-w-0 flex-1 truncate'>
        <Highlighted text={entry.title} ranges={ranges} />
      </span>
      {mark && mark !== 'hide' && (
        <span
          className='shrink-0 text-foreground-subtle'
          title={COMMAND_COPY.marks[mark]}
          aria-label={COMMAND_COPY.marks[mark]}
        >
          {mark === 'pin' ? <FaThumbtack /> : mark === 'boost' ? <FaArrowUp /> : <FaArrowDown />}
        </span>
      )}
      {entry.trail && (
        <span className='shrink-0 text-xs text-foreground-subtle'>{entry.trail}</span>
      )}
      {entry.shortcut && <CommandShortcut>{entry.shortcut}</CommandShortcut>}
    </CommandItem>
  );
}
