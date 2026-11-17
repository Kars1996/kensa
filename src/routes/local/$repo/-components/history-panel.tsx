import { useMemo, useRef } from 'react';

import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useVirtualizer } from '@tanstack/react-virtual';

import { formatAge } from '@/lib/format';
import type { GraphRow, RefLabel } from '@/lib/ipc';
import { graphQuery, unpushedQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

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
};

function Row({ repoId, row, graphWidth, selected, unpushed }: RowProps) {
  return (
    <Link
      to='/local/$repo/history'
      params={{ repo: String(repoId) }}
      search={{ sha: row.sha }}
      data-tip={`${row.shortSha} · ${row.author} · ${formatAge(row.committedAt)}\n${row.summary}`}
      className={cn(
        'flex h-full items-center rounded-lg pr-3 transition-colors hover:bg-white/4',
        selected &&
          'bg-sidebar-active shadow-[inset_0_1px_0_rgba(255,255,255,0.045)] hover:bg-sidebar-active'
      )}
    >
      <GraphCell row={row} width={graphWidth} />
      <span className='flex min-w-0 flex-1 flex-col justify-center gap-px'>
        <span className='flex min-w-0 items-center gap-1.5'>
          <span className='truncate text-[13px] font-medium'>{row.summary}</span>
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
  );
}

type Props = { repoId: number; sha?: string };

/** Every branch and merge as a graph. Hover a row for details. Click one to see its changes. */
export function HistoryPanel({ repoId, sha }: Props) {
  const { data: graph } = useQuery(graphQuery(repoId));
  const { data: unpushed } = useQuery(unpushedQuery(repoId));
  const scrollRef = useRef<HTMLDivElement>(null);
  const rows = graph?.rows ?? [];
  const unpushedShas = useMemo(
    () => new Set(unpushed?.commits.map((commit) => commit.sha)),
    [unpushed]
  );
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
      <p className='px-4 pt-1 pb-2 text-xs text-foreground-subtle'>
        {unpushed
          ? COPY.localRepo.history.summary(unpushed.commits.length)
          : COPY.localRepo.history.loading}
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
                />
              </div>
            );
          })}
        </div>
        {graph?.truncated && (
          <p className='px-3 py-2 text-xs text-foreground-subtle'>
            {COPY.localRepo.history.truncated(rows.length)}
          </p>
        )}
      </div>
    </>
  );
}
