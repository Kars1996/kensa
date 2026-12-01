import { useMemo, useRef, useState } from 'react';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useVirtualizer } from '@tanstack/react-virtual';

import { Private } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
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
import { Textarea } from '@/components/ui/textarea';
import { useRepoActions } from '@/hooks/use-repo-actions';
import { useRepoWorkItems } from '@/hooks/use-repo-work-items';
import type { Issue } from '@/lib/bindings.gen';
import { formatAge } from '@/lib/format';
import type { GraphRow, RefLabel } from '@/lib/ipc';
import { mentionedWorkItems } from '@/lib/issues-model';
import { useCommitLinks } from '@/lib/issues-queries';
import { commitDetailQuery, graphQuery, unpushedQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { addWorkItemToMessage, fullMessage } from '@/lib/work-items';

import { COPY } from '@/constants';

import { LinkWorkItemDialog } from './link-work-item-dialog';

const ROW_HEIGHT = 40;
const LANE_WIDTH = 14;
const GRAPH_PADDING = 8;
// Lanes past this are drawn clipped. A repo with 30 live branches stays readable.
const MAX_DRAWN_LANES = 10;

// One colour per lane, from the Kōbō tokens.
const LANE_COLORS = [
  '#6EA8F7',
  '#B16CEA',
  '#5CC98A',
  '#F2B46B',
  '#FF5E69',
  '#FF8156',
  '#A79BF0',
  '#9CC3FA'
];
const laneColor = (lane: number) => LANE_COLORS[lane % LANE_COLORS.length];
const laneX = (lane: number) => GRAPH_PADDING + lane * LANE_WIDTH + LANE_WIDTH / 2;

const REF_STYLE: Record<RefLabel['kind'], string> = {
  head: 'bg-info/15 text-info',
  branch: 'bg-secondary text-foreground',
  remote: 'bg-white/6 text-foreground-muted',
  tag: 'bg-warning/15 text-warning'
};

/** The lines and the dot of one row. Each row draws its own slice, so rows can be virtualised. */
function GraphCell({ row, width }: { row: GraphRow; width: number }) {
  const mid = ROW_HEIGHT / 2;
  return (
    <svg width={width} height={ROW_HEIGHT} className='shrink-0' aria-hidden>
      {row.edges.map((edge, index) => {
        const from = laneX(edge.from);
        const to = laneX(edge.to);
        // A bottom edge takes the colour of the lane it enters. The others take their own lane.
        const color = laneColor(edge.kind === 'bottom' ? edge.to : edge.from);
        let path: string;
        if (edge.kind === 'pass') path = `M${from} 0V${ROW_HEIGHT}`;
        else if (edge.kind === 'top') path = `M${from} 0C${from} ${mid} ${to} 0 ${to} ${mid}`;
        else path = `M${from} ${mid}C${from} ${ROW_HEIGHT} ${to} ${mid} ${to} ${ROW_HEIGHT}`;
        return (
          <path
            key={`${edge.kind}-${edge.from}-${edge.to}-${index}`}
            d={path}
            fill='none'
            stroke={color}
            strokeWidth={1.5}
            strokeLinecap='round'
          />
        );
      })}
      <circle
        cx={laneX(row.lane)}
        cy={mid}
        r={4.5}
        fill={laneColor(row.lane)}
        stroke='#161615'
        strokeWidth={2}
      />
      {row.parents.length > 1 && (
        // A merge gets a hollow centre.
        <circle cx={laneX(row.lane)} cy={mid} r={1.6} fill='#161615' />
      )}
    </svg>
  );
}

type RowProps = {
  repoId: number;
  row: GraphRow;
  graphWidth: number;
  selected: boolean;
  unpushed: boolean;
  /** A search result: no lines, since the commits are not in a row any more. */
  flat: boolean;
  /** Whether the repo has work items, which turns on the chips and the link item of the menu. */
  workItems: boolean;
  onUndo: () => void;
  onEdit: () => void;
  onLink: () => void;
};

function Row({
  repoId,
  row,
  graphWidth,
  selected,
  unpushed,
  flat,
  workItems,
  onUndo,
  onEdit,
  onLink
}: RowProps) {
  const isHead = row.refs.some((ref) => ref.kind === 'head');
  // A pushed commit is linked on Azure. The last unpushed commit gets `#id` in its message.
  const canLink = workItems && (!unpushed || isHead);
  const mentions = workItems ? mentionedWorkItems(row.summary) : [];
  return (
    <RowMenu
      items={() => [
        {
          label: COPY.localRepo.history.menu.copyHash,
          onSelect: () => void navigator.clipboard.writeText(row.sha)
        },
        {
          label: COPY.localRepo.history.menu.copyMessage,
          onSelect: () => void navigator.clipboard.writeText(row.summary)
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
        }
      ]}
    >
      <Link
        to='/local/$repo/history'
        params={{ repo: String(repoId) }}
        search={{ sha: row.sha }}
        data-tip={`${row.shortSha} · ${row.author} · ${formatAge(row.committedAt)}\n${row.summary}`}
        className={cn(
          'flex h-full items-center rounded-lg pr-3 transition-colors hover:bg-white/4',
          selected &&
            'bg-sidebar-active shadow-[inset_0_1px_0_color-mix(in_srgb,var(--color-white)_4%,transparent)] hover:bg-sidebar-active'
        )}
      >
        {flat ? <span className='w-3 shrink-0' /> : <GraphCell row={row} width={graphWidth} />}
        <span className='flex min-w-0 flex-1 flex-col justify-center gap-px'>
          <span className='flex min-w-0 items-center gap-1.5'>
            <span className='truncate text-[13px] font-medium'>
              <Private kind='branch'>{row.summary}</Private>
            </span>
            {mentions.map((id) => (
              <span
                key={id}
                className='shrink-0 rounded bg-white/6 px-1.5 py-px font-mono text-[10.5px] leading-4 text-foreground-muted'
              >
                #{id}
              </span>
            ))}
            {row.refs.map((ref) => (
              <span
                key={`${ref.kind}:${ref.name}`}
                className={cn(
                  'max-w-[120px] shrink-0 truncate rounded px-1.5 py-px text-[10.5px] leading-4',
                  REF_STYLE[ref.kind]
                )}
              >
                {ref.name}
              </span>
            ))}
          </span>
          <span className='flex items-center gap-2 text-xs text-foreground-subtle'>
            <span className='font-mono'>{row.shortSha}</span>
            <span className='min-w-0 flex-1 truncate'>{row.author}</span>
            {unpushed && <span className='text-info'>{COPY.localRepo.history.unpushedTag}</span>}
            <span className='tabular-nums'>{formatAge(row.committedAt)}</span>
          </span>
        </span>
      </Link>
    </RowMenu>
  );
}

type Props = { repoId: number; sha?: string };

/** Every branch and merge as a graph. Hover a row for details. Click one to see its changes. */
export function HistoryPanel({ repoId, sha }: Props) {
  const [limit, setLimit] = useState(400);
  const [search, setSearch] = useState('');
  const { data: graph } = useQuery({
    ...graphQuery(repoId, limit),
    placeholderData: keepPreviousData
  });
  const { fetch, undoCommit, amendMessage } = useRepoActions(repoId);
  const [editing, setEditing] = useState<GraphRow | null>(null);
  const [message, setMessage] = useState('');
  const [linking, setLinking] = useState<GraphRow | null>(null);
  const client = useQueryClient();
  const target = useRepoWorkItems(repoId);
  const commitLinks = useCommitLinks(target);
  const { data: unpushed } = useQuery(unpushedQuery(repoId));
  const scrollRef = useRef<HTMLDivElement>(null);
  const all = useMemo(() => graph?.rows ?? [], [graph]);
  const needle = search.trim().toLowerCase();
  const rows = useMemo(
    () =>
      needle === ''
        ? all
        : all.filter((row) =>
            `${row.summary} ${row.author} ${row.shortSha} ${row.refs.map((ref) => ref.name).join(' ')}`
              .toLowerCase()
              .includes(needle)
          ),
    [all, needle]
  );
  const unpushedShas = useMemo(
    () => new Set(unpushed?.commits.map((commit) => commit.sha)),
    [unpushed]
  );
  // The full message, since a row holds only its first line. It is read from the local repo.
  const openEditor = async (row: GraphRow, change?: (message: string) => string) => {
    const { commit } = await client.fetchQuery(commitDetailQuery(repoId, row.sha));
    const full = fullMessage(commit);
    setMessage(change ? change(full) : full);
    setEditing(row);
  };
  const linkTo = (row: GraphRow, issue: Issue) => {
    if (unpushedShas.has(row.sha)) {
      void openEditor(row, (full) => addWorkItemToMessage(full, issue.id));
    } else {
      commitLinks.link.mutate({ sha: row.sha, issue });
    }
  };
  const graphWidth =
    GRAPH_PADDING * 2 + Math.min(graph?.maxLanes ?? 1, MAX_DRAWN_LANES) * LANE_WIDTH;

  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => rows[index].sha,
    overscan: 12
  });

  return (
    <>
      <div className='flex items-center gap-2 px-3 pb-2'>
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={COPY.localRepo.history.search}
          className='h-8 flex-1 text-[13px]'
        />
        <button
          type='button'
          disabled={fetch.isPending}
          onClick={() => fetch.mutate()}
          data-tip={COPY.localRepo.history.fetchHint}
          className='h-8 rounded-lg bg-secondary px-3 text-[12.5px] transition-colors hover:bg-[#2d2d2b] disabled:opacity-50'
        >
          {fetch.isPending ? COPY.localRepo.history.fetching : COPY.localRepo.history.fetch}
        </button>
      </div>
      <p className='px-4 pb-2 text-xs text-foreground-subtle'>
        {COPY.localRepo.history.count(rows.length, all.length)}
        {unpushed ? ` · ${COPY.localRepo.history.summary(unpushed.commits.length)}` : ''}
      </p>
      <div ref={scrollRef} className='min-h-0 flex-1 overflow-y-auto px-2 pb-3'>
        <div className='relative w-full' style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => {
            const row = rows[item.index];
            return (
              <div
                key={row.sha}
                className='absolute top-0 left-0 w-full'
                style={{ height: item.size, transform: `translateY(${item.start}px)` }}
              >
                <Row
                  repoId={repoId}
                  row={row}
                  graphWidth={graphWidth}
                  selected={sha === row.sha}
                  unpushed={unpushedShas.has(row.sha)}
                  flat={needle !== ''}
                  workItems={target !== null}
                  onUndo={() => undoCommit.mutate()}
                  onEdit={() => void openEditor(row)}
                  onLink={() => setLinking(row)}
                />
              </div>
            );
          })}
        </div>
        {graph?.truncated && needle === '' && (
          <button
            type='button'
            onClick={() => setLimit((value) => value + 400)}
            className='mx-3 my-2 h-8 w-[calc(100%-1.5rem)] rounded-lg bg-secondary text-[12.5px] transition-colors hover:bg-[#2d2d2b]'
          >
            {COPY.localRepo.history.loadMore}
          </button>
        )}
        {rows.length === 0 && needle !== '' && (
          <p className='px-3 py-4 text-center text-xs text-foreground-subtle'>
            {COPY.localRepo.history.noMatch}
          </p>
        )}
      </div>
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
