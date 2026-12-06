import { memo } from 'react';

import type { LayoutRow } from '@/lib/graph-layout';

export type Density = 'compact' | 'comfortable';

/** Sizes per density. Rows are one line either way. */
export const GRAPH_METRICS = {
  compact: { row: 24, lane: 12, node: 3.5 },
  comfortable: { row: 34, lane: 16, node: 4.5 }
} as const;

const PADDING = 8;
// Lanes past this are drawn on the last column. A repo with 30 live branches stays readable.
export const MAX_DRAWN_LANES = 10;

// Eight lane colours from the design tokens, so the light theme follows. Blends fill the gaps
// between the status colours. A branch keeps its index, so its colour stays the same.
export const LANE_COLORS = [
  'var(--color-info)',
  'var(--color-positive)',
  'var(--color-warning)',
  'var(--color-negative)',
  'color-mix(in srgb, var(--color-info) 55%, var(--color-positive))',
  'var(--color-flag)',
  'color-mix(in srgb, var(--color-warning) 55%, var(--color-positive))',
  'var(--color-foreground-muted)'
] as const;

export const laneColor = (index: number) => LANE_COLORS[index % LANE_COLORS.length];

export function graphWidth(lanes: number, density: Density) {
  return PADDING * 2 + Math.min(lanes, MAX_DRAWN_LANES) * GRAPH_METRICS[density].lane;
}

const laneX = (lane: number, density: Density) =>
  PADDING +
  Math.min(lane, MAX_DRAWN_LANES - 1) * GRAPH_METRICS[density].lane +
  GRAPH_METRICS[density].lane / 2;

type Props = {
  row: LayoutRow;
  width: number;
  density: Density;
  isHead: boolean;
};

/**
 * The lines and the node of one row. Each row draws its own slice, so rows can be virtualised.
 * Lines bend over half a row with a vertical tangent at both ends, so a branch point and a merge
 * read as one smooth curve across two rows.
 */
export const GraphCell = memo(function GraphCell({ row, width, density, isHead }: Props) {
  const { row: height, node } = GRAPH_METRICS[density];
  const mid = height / 2;
  const cx = laneX(row.lane, density);
  const color = laneColor(row.color);
  return (
    <svg width={width} height={height} className='shrink-0 overflow-visible' aria-hidden>
      {row.edges.map((edge, index) => {
        const from = laneX(edge.from, density);
        const to = laneX(edge.to, density);
        // The lines run a pixel past the row, so rows next to each other leave no seam.
        let path: string;
        if (edge.kind === 'pass') path = `M${from} -1V${height + 1}`;
        else if (edge.kind === 'top') {
          path =
            from === to
              ? `M${from} -1V${mid}`
              : `M${from} -1C${from} ${mid * 0.9} ${to} ${mid * 0.1} ${to} ${mid}`;
        } else {
          path =
            from === to
              ? `M${from} ${mid}V${height + 1}`
              : `M${from} ${mid}C${from} ${mid * 1.9} ${to} ${mid * 1.1} ${to} ${height + 1}`;
        }
        return (
          <path
            key={`${edge.kind}-${edge.from}-${edge.to}-${index}`}
            d={path}
            fill='none'
            strokeWidth={1.5}
            strokeLinecap='round'
            style={{ stroke: laneColor(edge.color) }}
          />
        );
      })}
      {isHead && (
        <circle
          cx={cx}
          cy={mid}
          r={node + 3}
          fill='none'
          strokeWidth={1}
          style={{ stroke: color, opacity: 0.55 }}
        />
      )}
      {row.merge ? (
        // A merge is hollow: the panel colour inside, the lane colour round it.
        <circle
          cx={cx}
          cy={mid}
          r={node - 0.5}
          strokeWidth={1.5}
          style={{ stroke: color, fill: 'var(--color-inset)' }}
        />
      ) : (
        <circle
          cx={cx}
          cy={mid}
          r={node}
          style={{ fill: color, stroke: 'var(--color-inset)' }}
          strokeWidth={1.5}
        />
      )}
    </svg>
  );
});
