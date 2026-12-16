import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useVirtualizer } from '@tanstack/react-virtual';
import { FaBars, FaCrosshairs, FaGripLines } from 'react-icons/fa';

import { Private } from '@/components/global/private';
import { RowMenu, type MenuEntry } from '@/components/global/row-menu';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useSetting } from '@/hooks/use-setting';
import type { Issue } from '@/lib/bindings.gen';
import { formatAge, formatWhen, initials } from '@/lib/format';
import { maxLanes, type LayoutRow } from '@/lib/graph-layout';
import type { LogCommit, RefLabel } from '@/lib/ipc';
import { mentionedWorkItems } from '@/lib/issues-model';
import { useCommitLinks } from '@/lib/issues-queries/commits';
import { commitDetailQuery, unpushedQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { addWorkItemToMessage, fullMessage } from '@/lib/work-items';

import { COPY } from '@/constants';

import { hidesCommits, toFilter, type FilterSearch } from '../-lib/history-filter';
import { useRepoActions } from '../-lib/use-repo-actions';
import { useRepoWorkItems } from '../-lib/use-repo-work-items';
import { useCommitActions } from './commit-actions';
import { GRAPH_METRICS, GraphCell, graphWidth, laneColor, type Density } from './graph-cell';
import { HistoryFilters } from './history-filters';
import { LinkWorkItemDialog } from './link-work-item-dialog';
import { useHistoryPages } from './use-history-pages';

const REF_ORDER: Record<RefLabel['kind'], number> = { head: 0, branch: 1, tag: 2, remote: 3 };
// Chips shown before the subject. The rest are counted, and listed in the tooltip.
const MAX_CHIPS = 1;
// How many rows from an end of the loaded pages the next page starts to load.
const PREFETCH_ROWS = 40;
// How many pages a jump to HEAD may read before it gives up.
const SEEK_PAGES = 10;

type Item = { commit: LogCommit; layout: LayoutRow | null };

function RefChip({ label, color }: { label: RefLabel; color: string }) {
  const tinted = label.kind === 'head' || label.kind === 'branch';
  return (
    <span
      className={cn(
        'max-w-[110px] shrink-0 truncate rounded px-1.5 text-[10.5px] leading-4',
        label.kind === 'tag' && 'bg-warning/15 text-warning',
        label.kind === 'remote' && 'bg-surface-2 text-foreground-muted',
        label.kind === 'head' && 'font-medium'
      )}
      style={
        tinted
          ? { color, backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)` }
          : undefined
      }
    >
      {label.name}
    </span>
  );
}

type RowProps = {
  repoId: number;
  item: Item;
  density: Density;
  graphWidth: number;
  selected: boolean;
  unpushed: boolean;
  /** Whether the repo has work items, which turns on the chips and the link item of the menu. */
  workItems: boolean;
  onUndo: () => void;
  onEdit: () => void;
  onLink: () => void;
  /** More menu items for this commit, after the ones that belong to the row itself. */
  moreItems: (commit: LogCommit, isHead: boolean) => MenuEntry[];
};

function Row({
  repoId,
  item,
  density,
  graphWidth,
  selected,
  unpushed,
  workItems,
  onUndo,
  onEdit,
  onLink,
  moreItems
}: RowProps) {
  const { commit, layout } = item;
  const isHead = commit.refs.some((ref) => ref.kind === 'head');
  const merge = commit.parents.length > 1;
  // A pushed commit is linked on Azure. The last unpushed commit gets `#id` in its message.
  const canLink = workItems && (!unpushed || isHead);
  const mentions = workItems ? mentionedWorkItems(commit.summary) : [];
  // Local names lead. A remote name shows only when the commit has nothing else.
  const sorted = [...commit.refs].sort((a, b) => REF_ORDER[a.kind] - REF_ORDER[b.kind]);
  const local = sorted.filter((ref) => ref.kind !== 'remote');
  const refs = local.length > 0 ? local : sorted;
  const color = layout ? laneColor(layout.color) : 'var(--color-foreground-muted)';
  const comfortable = density === 'comfortable';
  return (
    <RowMenu
      items={() => [
        {
          label: COPY.localRepo.history.menu.copyHash,
          onSelect: () => void navigator.clipboard.writeText(commit.sha)
        },
        {
          label: COPY.localRepo.history.menu.copyMessage,
          onSelect: () => void navigator.clipboard.writeText(commit.summary)
        },
        'separator',
        {
          label: COPY.localRepo.history.menu.linkWorkItem,
          hidden: !canLink,
          onSelect: onLink
        },
        {
          label: COPY.localRepo.history.menu.editMessage,
          hidden: !(isHead && unpushed),
          onSelect: onEdit
        },
        {
          label: COPY.localRepo.history.menu.undo,
          hidden: !(isHead && unpushed),
          destructive: true,
          onSelect: onUndo
        },
        ...moreItems(commit, isHead)
      ]}
    >
      <Link
        to='/local/$repo/history'
        params={{ repo: String(repoId) }}
        search={(previous) => ({ ...previous, sha: commit.sha })}
        data-tip={`${commit.shortSha} · ${commit.author} · ${formatWhen(commit.committedAt)}\n${commit.summary}`}
        className={cn(
          'flex h-full items-center gap-1.5 rounded-md pr-2 transition-colors hover:bg-surface-1',
          selected && 'bg-sidebar-active edge-t hover:bg-sidebar-active'
        )}
      >
        {layout ? (
          <GraphCell row={layout} width={graphWidth} density={density} isHead={isHead} />
        ) : (
          <span className='w-2 shrink-0' />
        )}
        {refs.slice(0, MAX_CHIPS).map((ref) => (
          <RefChip key={`${ref.kind}:${ref.name}`} label={ref} color={color} />
        ))}
        {refs.length > MAX_CHIPS && (
          <span
            data-tip={refs
              .slice(MAX_CHIPS)
              .map((ref) => ref.name)
              .join('\n')}
            className='shrink-0 text-[10.5px] text-foreground-subtle'
          >
            {COPY.localRepo.history.moreRefs(refs.length - MAX_CHIPS)}
          </span>
        )}
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-[12.5px]',
            // A merge says little beyond "these joined", so it steps back.
            merge ? 'text-foreground-subtle' : 'text-foreground'
          )}
        >
          <Private kind='branch'>{commit.summary}</Private>
        </span>
        {mentions.map((id) => (
          <span
            key={id}
            className='shrink-0 rounded bg-surface-2 px-1.5 font-mono text-[10.5px] leading-4 text-foreground-muted'
          >
            #{id}
          </span>
        ))}
        {unpushed && (
          <span
            data-tip={COPY.localRepo.history.unpushedTag}
            className='size-1.5 shrink-0 rounded-full bg-info'
          />
        )}
        {comfortable && (
          <span className='hidden max-w-[84px] shrink-0 truncate text-[11.5px] text-foreground-subtle @min-[360px]:inline'>
            {commit.author}
          </span>
        )}
        <span
          data-tip={commit.author}
          className='hidden size-4 shrink-0 place-items-center @min-[300px]:grid rounded-full bg-surface-3 text-[8.5px] font-medium text-foreground-muted'
        >
          {initials(commit.author)}
        </span>
        <span className='w-9 shrink-0 text-right text-[11px] text-foreground-subtle tabular-nums'>
          {formatAge(commit.committedAt)}
        </span>
      </Link>
    </RowMenu>
  );
}

type Props = {
  repoId: number;
  sha?: string;
  filterSearch: FilterSearch;
  onFilterChange: (next: FilterSearch) => void;
};

/** Every branch and merge as a graph. Hover a row for details. Click one to see its changes. */
export function HistoryPanel({ repoId, sha, filterSearch, onFilterChange }: Props) {
  const [density, setDensity] = useSetting('historyDensity');
  const filter = useMemo(() => toFilter(filterSearch), [filterSearch]);
  const flat = hidesCommits(filter);
  const pages = useHistoryPages(repoId, filter, flat);
  const { fetch, undoCommit, amendMessage } = useRepoActions(repoId);
  const commitActions = useCommitActions(repoId);
  const [editing, setEditing] = useState<LogCommit | null>(null);
  const [message, setMessage] = useState('');
  const [linking, setLinking] = useState<LogCommit | null>(null);
  const client = useQueryClient();
  const target = useRepoWorkItems(repoId);
  const commitLinks = useCommitLinks(target);
  const { data: unpushed } = useQuery(unpushedQuery(repoId));
  const scrollRef = useRef<HTMLDivElement>(null);
  // A filter hides commits, so the lines between them would lie. Results are a plain list.
  const items = useMemo<Item[]>(
    () => pages.commits.map((commit, index) => ({ commit, layout: pages.rows[index] })),
    [pages.commits, pages.rows]
  );
  const unpushedShas = useMemo(
    () => new Set(unpushed?.commits.map((commit) => commit.sha)),
    [unpushed]
  );
  // The full message, since a row holds only its first line. It is read from the local repo.
  const openEditor = async (row: LogCommit, change?: (message: string) => string) => {
    const { commit } = await client.fetchQuery(commitDetailQuery(repoId, row.sha));
    const full = fullMessage(commit);
    setMessage(change ? change(full) : full);
    setEditing(row);
  };
  const linkTo = (row: LogCommit, issue: Issue) => {
    if (unpushedShas.has(row.sha)) {
      void openEditor(row, (full) => addWorkItemToMessage(full, issue.id));
    } else {
      commitLinks.link.mutate({ sha: row.sha, issue });
    }
  };
  const width = graphWidth(
    maxLanes(pages.rows.filter((row): row is LayoutRow => row !== null)),
    density
  );
  const rowHeight = GRAPH_METRICS[density].row;

  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    getItemKey: (index) => items[index].commit.sha,
    overscan: 16
  });
  const compact = density === 'compact';

  // Pages join and leave at the top as you scroll, and rows have one height, so the scroll
  // position moves by exactly the rows that came or went. The list stays where the eye is.
  const previousSkip = useRef(pages.firstSkip);
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (scroller && previousSkip.current !== pages.firstSkip) {
      scroller.scrollTop += (previousSkip.current - pages.firstSkip) * rowHeight;
    }
    previousSkip.current = pages.firstSkip;
  }, [pages.firstSkip, rowHeight]);

  // A new search starts at the top.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [filter]);

  // The next page loads before you reach it, in whichever direction you scroll.
  const visible = virtualizer.getVirtualItems();
  const firstRow = visible[0]?.index;
  const lastRow = visible.at(-1)?.index;
  const { hasNextPage, hasPreviousPage, busy, fetchNextPage, fetchPreviousPage } = pages;
  useEffect(() => {
    if (busy || firstRow === undefined || lastRow === undefined) return;
    if (hasNextPage && lastRow >= items.length - PREFETCH_ROWS) void fetchNextPage();
    else if (hasPreviousPage && firstRow <= PREFETCH_ROWS) void fetchPreviousPage();
  }, [
    busy,
    firstRow,
    lastRow,
    items.length,
    hasNextPage,
    hasPreviousPage,
    fetchNextPage,
    fetchPreviousPage
  ]);

  // Jump to the commit you are on. When it is not loaded, start again from the top and read pages
  // until it shows up.
  const seeking = useRef(0);
  const headIndex = items.findIndex((item) => item.commit.refs.some((ref) => ref.kind === 'head'));
  useEffect(() => {
    if (seeking.current === 0) return;
    if (headIndex >= 0) {
      seeking.current = 0;
      virtualizer.scrollToIndex(headIndex, { align: 'center' });
    } else if (pages.firstSkip === 0 && hasNextPage && !busy) {
      seeking.current -= 1;
      void fetchNextPage();
    } else if (!hasNextPage) {
      seeking.current = 0;
    }
  }, [headIndex, pages.firstSkip, hasNextPage, busy, fetchNextPage, virtualizer]);
  const jumpToHead = async () => {
    if (headIndex >= 0) {
      virtualizer.scrollToIndex(headIndex, { align: 'center' });
      return;
    }
    seeking.current = SEEK_PAGES;
    scrollRef.current?.scrollTo({ top: 0 });
    await pages.restart();
  };
  return (
    <>
      <HistoryFilters search={filterSearch} onChange={onFilterChange}>
        <button
          type='button'
          disabled={fetch.isPending}
          onClick={() => fetch.mutate()}
          data-tip={COPY.localRepo.history.fetchHint}
          className='h-8 rounded-lg bg-secondary px-3 text-[12.5px] transition-colors hover:bg-secondary-hover disabled:opacity-50'
        >
          {fetch.isPending ? COPY.localRepo.history.fetching : COPY.localRepo.history.fetch}
        </button>
        <button
          type='button'
          onClick={() => setDensity(compact ? 'comfortable' : 'compact')}
          aria-label={
            compact
              ? COPY.localRepo.history.density.toComfortable
              : COPY.localRepo.history.density.toCompact
          }
          data-tip={
            compact
              ? COPY.localRepo.history.density.toComfortable
              : COPY.localRepo.history.density.toCompact
          }
          className='grid size-8 place-items-center rounded-lg text-foreground-muted transition-colors hover:bg-surface-2 hover:text-foreground'
        >
          {compact ? <FaGripLines className='size-3.5' /> : <FaBars className='size-3.5' />}
        </button>
        <button
          type='button'
          onClick={() => void jumpToHead()}
          aria-label={COPY.localRepo.history.jumpToHead}
          data-tip={COPY.localRepo.history.jumpToHead}
          className='grid size-8 place-items-center rounded-lg text-foreground-muted transition-colors hover:bg-surface-2 hover:text-foreground'
        >
          <FaCrosshairs className='size-3.5' />
        </button>
      </HistoryFilters>
      <div
        ref={scrollRef}
        className='@container min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2'
      >
        <div className='relative w-full' style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((virtualItem) => {
            const item = items[virtualItem.index];
            return (
              <div
                key={item.commit.sha}
                className='absolute top-0 left-0 w-full'
                style={{
                  height: virtualItem.size,
                  transform: `translateY(${virtualItem.start}px)`
                }}
              >
                <Row
                  repoId={repoId}
                  item={item}
                  density={density}
                  graphWidth={width}
                  selected={sha === item.commit.sha}
                  unpushed={unpushedShas.has(item.commit.sha)}
                  workItems={target !== null}
                  onUndo={() => undoCommit.mutate()}
                  onEdit={() => void openEditor(item.commit)}
                  onLink={() => setLinking(item.commit)}
                  moreItems={commitActions.menu}
                />
              </div>
            );
          })}
        </div>
        {items.length === 0 && flat && (
          <p className='px-3 py-4 text-center text-xs text-foreground-subtle'>
            {COPY.localRepo.history.noMatch}
          </p>
        )}
      </div>
      <p className='flex shrink-0 gap-1.5 border-t border-line-subtle px-4 py-2 text-xs text-foreground-subtle'>
        <span>{COPY.localRepo.history.footer.commits(pages.total)}</span>
        {unpushed && (
          <>
            <span aria-hidden>·</span>
            <span>
              {unpushed.commits.length === 0
                ? COPY.localRepo.history.footer.allPushed
                : COPY.localRepo.history.footer.notPushed(unpushed.commits.length)}
            </span>
          </>
        )}
        <span aria-hidden>·</span>
        <span>
          {COPY.localRepo.history.footer.fetched(
            pages.fetchedAt == null ? null : formatAge(pages.fetchedAt / 1000)
          )}
        </span>
      </p>
      {commitActions.dialogs}
      {target && (
        <LinkWorkItemDialog
          open={linking !== null}
          onOpenChange={(open) => !open && setLinking(null)}
          instanceId={target.instanceId}
          linked={linking ? mentionedWorkItems(linking.summary) : []}
          pushed={linking !== null && !unpushedShas.has(linking.sha)}
          onPick={(issue) => linking && linkTo(linking, issue)}
        />
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent showCloseButton={false} className='sm:max-w-md'>
          <DialogHeader>
            <DialogTitle>{COPY.localRepo.history.editTitle}</DialogTitle>
            <DialogDescription>{COPY.localRepo.history.editBody}</DialogDescription>
          </DialogHeader>
          <Textarea
            autoFocus
            rows={3}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className='resize-none bg-well font-mono text-[13px]'
          />
          <DialogFooter>
            <Button variant='ghost' onClick={() => setEditing(null)}>
              {COPY.mr.cancel}
            </Button>
            <Button
              disabled={!message.trim() || amendMessage.isPending}
              onClick={() => amendMessage.mutate(message, { onSuccess: () => setEditing(null) })}
            >
              {COPY.localRepo.history.editSave}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
