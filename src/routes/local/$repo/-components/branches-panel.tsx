import { useMemo, useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import { FaBroom, FaSyncAlt } from 'react-icons/fa';

import { Private } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
import { Segmented } from '@/components/global/segmented';
import { formatAge } from '@/lib/format';
import { commands, type BranchStat, type BranchStats } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { arrangeBranches, type BranchOptions } from './branch-sort';
import { GoneBranchesDialog } from './gone-branches-dialog';
import { useRemoteDelete } from './remote-delete-dialog';

const COPY_BRANCHES = COPY.localRepo.branches;

type Props = {
  repoId: number;
  stats: BranchStats | undefined;
  failed: boolean;
  limit: number;
  onShowMore: () => void;
  options: BranchOptions;
  onOptions: (options: BranchOptions) => void;
  selected: string | undefined;
  onSelect: (fullRef: string) => void;
};

function FilterToggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type='button'
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'inline-flex h-6 items-center rounded-md px-2 text-xs font-medium ring-1 transition-colors',
        on
          ? 'bg-info/14 text-[#9CC3FA] ring-info/30'
          : 'text-foreground-muted ring-line hover:text-foreground'
      )}
    >
      {label}
    </button>
  );
}

function BranchRow({
  item,
  active,
  onSelect,
  onDeleteRemote
}: {
  item: BranchStat;
  active: boolean;
  onSelect: () => void;
  onDeleteRemote: () => void;
}) {
  return (
    <RowMenu
      disabled={!item.remote}
      items={() => [
        {
          label: COPY_BRANCHES.deleteFromRemote,
          destructive: true,
          onSelect: onDeleteRemote
        }
      ]}
    >
      <li>
        <button
          type='button'
          onClick={onSelect}
          aria-current={active ? 'true' : undefined}
          className={cn(
            'flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-surface-1',
            active && 'bg-surface-2 ring-1 ring-line-subtle'
          )}
        >
          <span className='flex items-center gap-2'>
            <span className='min-w-0 flex-1 truncate text-[13px] font-medium'>
              <Private kind='branch'>{item.name}</Private>
            </span>
            {item.current && (
              <span className='rounded bg-info/15 px-1.5 text-[11px] text-info'>
                {COPY_BRANCHES.current}
              </span>
            )}
            {item.remote && (
              <span className='rounded bg-surface-3 px-1.5 text-[11px] text-foreground-muted'>
                {COPY_BRANCHES.remote}
              </span>
            )}
            {item.merged && item.base && (
              <span className='rounded bg-positive/15 px-1.5 text-[11px] text-positive'>
                {COPY_BRANCHES.merged}
              </span>
            )}
          </span>
          {item.base ? (
            <span className='flex items-center gap-2 font-mono text-xs text-foreground-muted tabular-nums'>
              <span>↑{item.ahead}</span>
              <span>↓{item.behind}</span>
              <span className='text-foreground-subtle'>{COPY.localRepo.fileCount(item.files)}</span>
              <span className='text-positive'>+{item.added}</span>
              <span className='text-negative'>−{item.removed}</span>
            </span>
          ) : (
            <span className='text-xs text-foreground-subtle'>{COPY_BRANCHES.noBaseRow}</span>
          )}
          <span className='truncate text-xs text-foreground-subtle'>
            {COPY_BRANCHES.lastCommit(
              item.lastAuthor,
              item.lastCommitAt ? formatAge(item.lastCommitAt) : ''
            )}
          </span>
        </button>
      </li>
    </RowMenu>
  );
}

/** Every branch with how it stands against its base, with a sort, two filters and a refresh. */
export function BranchesPanel({
  repoId,
  stats,
  failed,
  limit,
  onShowMore,
  options,
  onOptions,
  selected,
  onSelect
}: Props) {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const remoteDelete = useRemoteDelete(repoId);
  const rows = useMemo(
    () => arrangeBranches(stats?.branches ?? [], options),
    [stats?.branches, options]
  );
  const refresh = async () => {
    setRefreshing(true);
    try {
      // Ask the core to skip its short cache, then hand the answer to the page.
      const fresh = await commands.getBranchStats(repoId, limit, !options.hideRemote, true);
      queryClient.setQueryData(queryKeys.branchStats(repoId, limit, !options.hideRemote), fresh);
      void queryClient.invalidateQueries({ queryKey: [...queryKeys.repo(repoId), 'branch-diff'] });
    } finally {
      setRefreshing(false);
    }
  };
  const loadedCount = stats?.branches.length ?? 0;
  const total = stats?.total ?? 0;
  let body;
  if (failed)
    body = <p className='p-4 text-[13px] text-foreground-subtle'>{COPY.localRepo.actionFailed}</p>;
  else if (!stats)
    body = <p className='p-4 text-[13px] text-foreground-subtle'>{COPY_BRANCHES.loading}</p>;
  else if (total === 0)
    body = <p className='p-4 text-[13px] text-foreground-subtle'>{COPY_BRANCHES.empty}</p>;
  else if (rows.length === 0)
    body = <p className='p-4 text-[13px] text-foreground-subtle'>{COPY_BRANCHES.noMatches}</p>;
  else
    body = (
      <ul className='flex flex-col gap-0.5 p-1.5'>
        {rows.map((item) => (
          <BranchRow
            key={item.fullRef}
            item={item}
            active={item.fullRef === selected}
            onSelect={() => onSelect(item.fullRef)}
            onDeleteRemote={() => void remoteDelete.request(item.name)}
          />
        ))}
      </ul>
    );
  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div className='flex flex-col gap-2 px-2.5 py-2'>
        <div className='flex items-center gap-2'>
          <Segmented
            value={options.sort}
            onChange={(sort) => onOptions({ ...options, sort })}
            options={[
              { value: 'recent', label: COPY_BRANCHES.sort.recent },
              { value: 'changes', label: COPY_BRANCHES.sort.changes },
              { value: 'ahead', label: COPY_BRANCHES.sort.ahead }
            ]}
          />
          <span className='flex-1' />
          <button
            type='button'
            onClick={() => setCleaning(true)}
            aria-label={COPY_BRANCHES.cleanUp.open}
            data-tip={COPY_BRANCHES.cleanUp.open}
            className='grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-surface-3 hover:text-foreground'
          >
            <FaBroom size={12} />
          </button>
          <button
            type='button'
            onClick={() => void refresh()}
            disabled={refreshing}
            aria-label={COPY_BRANCHES.refresh}
            data-tip={refreshing ? COPY_BRANCHES.refreshing : COPY_BRANCHES.refresh}
            className='grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-surface-3 hover:text-foreground disabled:opacity-50'
          >
            <FaSyncAlt size={11} className={cn(refreshing && 'animate-spin')} />
          </button>
        </div>
        <div className='flex flex-wrap gap-1.5'>
          <FilterToggle
            on={options.hideMerged}
            label={COPY_BRANCHES.hideMerged}
            onClick={() => onOptions({ ...options, hideMerged: !options.hideMerged })}
          />
          <FilterToggle
            on={options.hideRemote}
            label={COPY_BRANCHES.hideRemote}
            onClick={() => onOptions({ ...options, hideRemote: !options.hideRemote })}
          />
        </div>
        {stats?.detached && <p className='text-xs text-warning'>{COPY_BRANCHES.detached}</p>}
        {stats && !stats.defaultBase && total > 0 && (
          <p className='text-xs text-foreground-subtle'>{COPY_BRANCHES.noBase}</p>
        )}
      </div>
      <div className='min-h-0 flex-1 overflow-y-auto'>{body}</div>
      {remoteDelete.dialog}
      <GoneBranchesDialog repoId={repoId} open={cleaning} onClose={() => setCleaning(false)} />
      {stats && total > loadedCount && (
        <div className='flex items-center gap-2 px-2.5 py-2 text-xs text-foreground-subtle'>
          <span className='flex-1'>{COPY_BRANCHES.showing(loadedCount, total)}</span>
          <button
            type='button'
            onClick={onShowMore}
            className='rounded-md px-2 py-1 text-foreground-muted ring-1 ring-line transition-colors hover:text-foreground'
          >
            {COPY_BRANCHES.showMore(total - loadedCount)}
          </button>
        </div>
      )}
    </div>
  );
}
