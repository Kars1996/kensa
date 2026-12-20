import { useCallback, useMemo } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FaCheck, FaExternalLinkAlt, FaRegClock, FaRegCopy, FaRegCircle } from 'react-icons/fa';

import { type RowSelection } from '@/components/global/mr-table';
import { SelectionAction, SelectionBar } from '@/components/global/selection-bar';
import { useRangeSelection } from '@/hooks/use-range-selection';
import { useSnooze } from '@/hooks/use-snooze';
import type { MergeRequestRow } from '@/lib/ipc';
import { mrKeyOf } from '@/lib/keys';
import { markRead, markUnread } from '@/lib/notify';

import { COPY } from '@/constants';

// Opening a tab for every row of a large selection would be an accident.
const MAX_OPEN = 8;

/**
 * Selecting merge requests of a table with Shift and Ctrl or Cmd clicks, plus the floating bar of
 * bulk actions. `rows` is the order the rows are shown in.
 */
export function useMrSelection(rows: MergeRequestRow[]) {
  const queryClient = useQueryClient();
  const snooze = useSnooze();
  const byKey = useMemo(() => new Map(rows.map((row) => [mrKeyOf(row), row])), [rows]);
  const keys = useMemo(() => rows.map(mrKeyOf), [rows]);
  const range = useRangeSelection(keys);

  const chosen = useMemo(
    () => range.items.map((key) => byKey.get(key)).filter((row) => row !== undefined),
    [range.items, byKey]
  );

  const selection: RowSelection = useMemo(
    () => ({
      isSelected: (row) => range.isSelected(mrKeyOf(row)),
      onSelect: (row, event, force) => range.select(mrKeyOf(row), event, force)
    }),
    [range]
  );

  const links = chosen.map((row) => row.webUrl);
  const allSnoozed = chosen.length > 0 && chosen.every((row) => snooze.isSnoozed(row));
  const { clear } = range;
  const copy = COPY.selection;
  const after = useCallback(() => clear(), [clear]);

  const bar = (
    <SelectionBar count={range.count} onClear={clear}>
      <SelectionAction
        label={copy.markRead}
        icon={<FaCheck size={11} />}
        onClick={() => {
          markRead(queryClient, chosen.map(mrKeyOf));
          after();
        }}
      />
      <SelectionAction
        label={copy.markUnread}
        icon={<FaRegCircle size={11} />}
        onClick={() => {
          markUnread(queryClient, chosen.map(mrKeyOf));
          after();
        }}
      />
      <SelectionAction
        label={allSnoozed ? copy.unsnooze : copy.snooze}
        icon={<FaRegClock size={11} />}
        onClick={() => {
          snooze.setMany(chosen, !allSnoozed);
          after();
        }}
      />
      <SelectionAction
        label={copy.openInBrowser}
        icon={<FaExternalLinkAlt size={10} />}
        onClick={() => {
          for (const url of links.slice(0, MAX_OPEN)) void openUrl(url);
        }}
      />
      <SelectionAction
        label={copy.copyLinks}
        icon={<FaRegCopy size={11} />}
        onClick={() => void navigator.clipboard.writeText(links.join('\n'))}
      />
    </SelectionBar>
  );

  return { selection, bar };
}
