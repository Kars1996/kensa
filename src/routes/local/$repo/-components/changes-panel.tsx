import { useMemo, useRef, useState, type MouseEvent } from 'react';

import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useVirtualizer } from '@tanstack/react-virtual';
import { FaMinus, FaPlus, FaUndo } from 'react-icons/fa';

import { SelectionAction, SelectionBar } from '@/components/global/selection-bar';
import { BranchTodos } from '@/components/personal/branch-todos';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useRangeSelection } from '@/hooks/use-range-selection';
import { useRepoActions } from '@/hooks/use-repo-actions';
import { useSetting } from '@/hooks/use-setting';
import type { ChangeEntry, ChangeStatus } from '@/lib/ipc';
import { localReposQuery, statusQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { CommitBox } from './commit-box';
import { FileContextMenu, type MenuTarget } from './file-context-menu';
import type { FileSource } from './sources';

const BADGE: Record<ChangeStatus, { letter: string; className: string }> = {
  added: { letter: 'A', className: 'bg-positive/15 text-positive' },
  modified: { letter: 'M', className: 'bg-info/15 text-info' },
  deleted: { letter: 'D', className: 'bg-negative/15 text-negative' },
  renamed: { letter: 'R', className: 'bg-warning/15 text-warning' },
  untracked: { letter: 'U', className: 'bg-positive/15 text-positive' },
  conflicted: { letter: '!', className: 'bg-negative/15 text-negative' }
};

function splitPath(path: string) {
  const index = path.lastIndexOf('/');
  return index === -1
    ? { dir: '', name: path }
    : { dir: path.slice(0, index + 1), name: path.slice(index + 1) };
}

const rowKey = (source: FileSource, path: string) => `${source}:${path}`;

type RowProps = {
  repoId: number;
  repoPath: string;
  entry: ChangeEntry;
  source: FileSource;
  selected: boolean;
  onClick: (event: MouseEvent) => void;
  onOpenMenu: () => void;
  getTargets: () => MenuTarget[];
  onToggle: () => void;
  onDiscard: (entries: ChangeEntry[]) => void;
};

function FileRow({
  repoId,
  repoPath,
  entry,
  source,
  selected,
  onClick,
  onOpenMenu,
  getTargets,
  onToggle,
  onDiscard
}: RowProps) {
  const { dir, name } = splitPath(entry.path);
  const staged = source === 'staged';
  const badge = BADGE[entry.status];
  const iconButton =
    'grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-surface-3 hover:text-foreground';
  return (
    <FileContextMenu
      repoId={repoId}
      repoPath={repoPath}
      getTargets={getTargets}
      onOpen={onOpenMenu}
      onDiscard={onDiscard}
      className={cn(
        'group/row relative flex h-8 items-center rounded-lg row-hover',
        selected && 'bg-selected hover:bg-selected'
      )}
    >
      <Link
        to='/local/$repo/changes'
        params={{ repo: String(repoId) }}
        search={{ file: entry.path, source }}
        data-tip={COPY.localRepo.changes.status[entry.status]}
        onClick={onClick}
        className='flex min-w-0 flex-1 items-center gap-2 px-2 text-[13px]'
      >
        <span
          className={cn(
            'grid size-[18px] shrink-0 place-items-center rounded font-mono text-[10.5px] font-semibold',
            badge.className
          )}
        >
          {badge.letter}
        </span>
        <span className='min-w-0 flex-1 truncate'>
          <span className={cn(selected && 'font-medium')}>{name}</span>
          <span className='ml-1.5 text-xs text-foreground-subtle'>{dir}</span>
        </span>
      </Link>
      <div className='hidden shrink-0 items-center pr-1 group-focus-within/row:flex group-hover/row:flex'>
        {!staged && (
          <button
            type='button'
            aria-label={COPY.localRepo.changes.discard}
            data-tip={COPY.localRepo.changes.discard}
            onClick={() => onDiscard([entry])}
            className={iconButton}
          >
            <FaUndo size={10} />
          </button>
        )}
        <button
          type='button'
          aria-label={staged ? COPY.localRepo.changes.unstage : COPY.localRepo.changes.stage}
          data-tip={staged ? COPY.localRepo.changes.unstage : COPY.localRepo.changes.stage}
          onClick={onToggle}
          className={iconButton}
        >
          {staged ? <FaMinus size={10} /> : <FaPlus size={10} />}
        </button>
      </div>
    </FileContextMenu>
  );
}

type HeaderProps = { title: string; count: number; actionLabel: string; onAction: () => void };

function SectionHeader({ title, count, actionLabel, onAction }: HeaderProps) {
  return (
    <div className='group/section flex h-7 items-center gap-2 px-2 text-xs font-medium text-foreground-subtle'>
      <span>{title}</span>
      <span className='tabular-nums'>{count}</span>
      <span className='flex-1' />
      <button
        type='button'
        onClick={onAction}
        className='rounded px-1.5 py-0.5 opacity-0 transition-[opacity,background-color,color] group-focus-within/section:opacity-100 group-hover/section:opacity-100 hover:bg-surface-2 hover:text-foreground'
      >
        {actionLabel}
      </button>
    </div>
  );
}

type Row =
  | ({ kind: 'header'; key: string } & HeaderProps)
  | { kind: 'file'; key: string; entry: ChangeEntry; source: FileSource };

const HEADER_HEIGHT = 28;
const FILE_HEIGHT = 32;

type Props = { repoId: number; file?: string; source?: FileSource };

export function ChangesPanel({ repoId, file, source }: Props) {
  const { data: status } = useQuery(statusQuery(repoId));
  const { data: repos } = useQuery(localReposQuery);
  const { stage, unstage, discard } = useRepoActions(repoId);
  const [filter, setFilter] = useState('');
  const [pendingDiscard, setPendingDiscard] = useState<ChangeEntry[] | null>(null);
  const [confirmDestructive] = useSetting('confirmDestructive');
  const repoPath = repos?.find((repo) => repo.id === repoId)?.path ?? '';

  const match = (entry: ChangeEntry) =>
    entry.path.toLowerCase().includes(filter.trim().toLowerCase());
  const staged = (status?.staged ?? []).filter(match);
  const unstaged = (status?.unstaged ?? []).filter(match);
  const total = (status?.staged.length ?? 0) + (status?.unstaged.length ?? 0);

  const rows: Row[] = [];
  if (staged.length > 0) {
    rows.push({
      kind: 'header',
      key: 'header:staged',
      title: COPY.localRepo.changes.staged,
      count: staged.length,
      actionLabel: COPY.localRepo.changes.unstageAll,
      onAction: () => unstage.mutate([])
    });
    for (const entry of staged) {
      rows.push({ kind: 'file', key: rowKey('staged', entry.path), entry, source: 'staged' });
    }
  }
  if (unstaged.length > 0) {
    rows.push({
      kind: 'header',
      key: 'header:unstaged',
      title: COPY.localRepo.changes.unstaged,
      count: unstaged.length,
      actionLabel: COPY.localRepo.changes.stageAll,
      onAction: () => stage.mutate([])
    });
    for (const entry of unstaged) {
      const entrySource: FileSource = entry.status === 'untracked' ? 'untracked' : 'unstaged';
      rows.push({
        kind: 'file',
        key: rowKey(entrySource, entry.path),
        entry,
        source: entrySource
      });
    }
  }
  const fileRows = rows.filter((row): row is Extract<Row, { kind: 'file' }> => row.kind === 'file');
  const fileKeys = useMemo(() => fileRows.map((row) => row.key), [fileRows]);
  // Rows picked with Shift or Ctrl. The right-click menu and the bar act on all of them.
  const picks = useRangeSelection(fileKeys);
  const { selected: picked } = picks;

  const handleClick = (event: MouseEvent, key: string) => {
    if (picks.select(key, event)) {
      event.preventDefault();
      return;
    }
    // A plain click picks that row alone and opens it.
    picks.clear();
    picks.toggle(key);
  };

  const openMenu = (key: string) => {
    // Right-click on a row outside the pick picks that row alone.
    if (!picked.has(key)) {
      picks.clear();
      picks.toggle(key);
    }
  };

  const getTargets = (key: string): MenuTarget[] => {
    const keys = picked.has(key) ? picked : new Set([key]);
    return fileRows
      .filter((row) => keys.has(row.key))
      .map((row) => ({ entry: row.entry, source: row.source }));
  };
  const chosen = fileRows.filter((row) => picked.has(row.key));
  const chosenStaged = chosen.filter((row) => row.source === 'staged');
  const chosenOpen = chosen.filter((row) => row.source !== 'staged');

  const scrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (rows[index].kind === 'header' ? HEADER_HEIGHT : FILE_HEIGHT),
    getItemKey: (index) => rows[index].key,
    overscan: 12
  });

  const runDiscard = (entries: ChangeEntry[]) =>
    discard.mutate({
      tracked: entries.filter((entry) => entry.status !== 'untracked').map((e) => e.path),
      untracked: entries.filter((entry) => entry.status === 'untracked').map((e) => e.path)
    });
  // The Ask before destructive actions setting turns the question off.
  const requestDiscard = (entries: ChangeEntry[]) =>
    confirmDestructive ? setPendingDiscard(entries) : runDiscard(entries);
  const confirmDiscard = () => {
    if (!pendingDiscard) return;
    runDiscard(pendingDiscard);
    setPendingDiscard(null);
  };

  return (
    <>
      <div className='px-2.5 pb-1.5'>
        <Input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder={COPY.localRepo.changes.filter}
          className='h-8 bg-well text-[13px]'
        />
      </div>
      <div className='relative flex min-h-0 flex-1 flex-col'>
        <div ref={scrollRef} className='min-h-0 flex-1 overflow-y-auto px-2'>
          {total === 0 && (
            <p className='px-2 py-4 text-xs text-foreground-subtle'>
              {COPY.localRepo.changes.empty}
            </p>
          )}
          {/* Only the rows in view exist in the page. A change of 5,000 files stays smooth. */}
          <div className='relative w-full' style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((item) => {
              const row = rows[item.index];
              return (
                <div
                  key={row.key}
                  className='absolute top-0 left-0 w-full'
                  style={{ height: item.size, transform: `translateY(${item.start}px)` }}
                >
                  {row.kind === 'header' ? (
                    <SectionHeader {...row} />
                  ) : (
                    <FileRow
                      repoId={repoId}
                      repoPath={repoPath}
                      entry={row.entry}
                      source={row.source}
                      selected={
                        picked.has(row.key) ||
                        (picked.size === 0 && file === row.entry.path && source === row.source)
                      }
                      onClick={(event) => handleClick(event, row.key)}
                      onOpenMenu={() => openMenu(row.key)}
                      getTargets={() => getTargets(row.key)}
                      onToggle={() =>
                        row.source === 'staged'
                          ? unstage.mutate([row.entry.path])
                          : stage.mutate([row.entry.path])
                      }
                      onDiscard={requestDiscard}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {picks.count > 1 && (
          <SelectionBar count={picks.count} onClear={picks.clear}>
            {chosenOpen.length > 0 && (
              <SelectionAction
                label={COPY.selection.stage}
                icon={<FaPlus size={10} />}
                onClick={() => stage.mutate(chosenOpen.map((row) => row.entry.path))}
              />
            )}
            {chosenStaged.length > 0 && (
              <SelectionAction
                label={COPY.selection.unstage}
                icon={<FaMinus size={10} />}
                onClick={() => unstage.mutate(chosenStaged.map((row) => row.entry.path))}
              />
            )}
            {chosenOpen.length > 0 && (
              <SelectionAction
                destructive
                label={COPY.selection.discard}
                icon={<FaUndo size={10} />}
                onClick={() => requestDiscard(chosenOpen.map((row) => row.entry))}
              />
            )}
          </SelectionBar>
        )}
      </div>
      <BranchTodos repoId={repoId} />
      <CommitBox repoId={repoId} />
      <Dialog
        open={pendingDiscard !== null}
        onOpenChange={(open) => !open && setPendingDiscard(null)}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{COPY.localRepo.discardConfirm.title}</DialogTitle>
            <DialogDescription>
              {pendingDiscard && pendingDiscard.length > 1
                ? COPY.localRepo.discardConfirm.bodyMany(pendingDiscard.length)
                : COPY.localRepo.discardConfirm.body(pendingDiscard?.[0]?.path ?? '')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setPendingDiscard(null)}>
              {COPY.localRepo.discardConfirm.cancel}
            </Button>
            <Button variant='destructive' onClick={confirmDiscard}>
              {COPY.localRepo.discardConfirm.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
