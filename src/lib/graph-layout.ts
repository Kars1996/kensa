/**
 * Lane layout for the commit graph. It is pure: no React, no IPC, no imports, so node can test it.
 *
 * Commits arrive newest first, children before parents. A lane waits for one commit hash. A
 * lane keeps its colour from the commit that opens it until the branch ends. The layout is a
 * resumable state machine: `state` holds what a later page needs to continue the same lanes.
 */

/** How many colours the palette has. The UI maps a colour index to a design token. */
export const LANE_COLOR_COUNT = 8;

export type LayoutCommit = { sha: string; parents: string[] };

type Slot = { sha: string; color: number } | null;

/** The lanes after a page. Small and plain, so a page can start again from it. */
export type LayoutState = { slots: Slot[]; nextColor: number };

export type EdgeKind = 'pass' | 'top' | 'bottom';

/** One line in a row. `pass` runs through, `top` enters the node, `bottom` leaves it. */
export type LayoutEdge = { kind: EdgeKind; from: number; to: number; color: number };

export type LayoutRow = {
  lane: number;
  color: number;
  /** More than one parent: drawn hollow. */
  merge: boolean;
  edges: LayoutEdge[];
  /** Lanes this row touches, counting the lines that pass through. */
  laneCount: number;
};

export function emptyLayout(): LayoutState {
  return { slots: [], nextColor: 0 };
}

/**
 * The next palette colour that no live lane holds, so neighbouring branches differ. With every
 * colour taken, the palette repeats in order.
 */
function pickColor(slots: Slot[], counter: number) {
  const used = new Set(slots.flatMap((slot) => (slot ? [slot.color] : [])));
  for (let step = 0; step < LANE_COLOR_COUNT; step += 1) {
    const color = (counter + step) % LANE_COLOR_COUNT;
    if (!used.has(color)) return color;
  }
  return counter % LANE_COLOR_COUNT;
}

function freeIndex(slots: Slot[]) {
  const free = slots.indexOf(null);
  return free === -1 ? slots.length : free;
}

/** Put the next commits into lanes, starting from `state`. The input state is not changed. */
export function layoutPage(
  state: LayoutState,
  commits: LayoutCommit[]
): { rows: LayoutRow[]; state: LayoutState } {
  const slots: Slot[] = state.slots.map((slot) => (slot ? { ...slot } : null));
  let nextColor = state.nextColor;
  const rows: LayoutRow[] = [];

  const claim = (index: number, sha: string) => {
    const color = pickColor(slots, nextColor);
    nextColor = color + 1;
    slots[index] = { sha, color };
    return color;
  };

  for (const commit of commits) {
    const before = slots.length;
    const matching: number[] = [];
    slots.forEach((slot, index) => {
      if (slot?.sha === commit.sha) matching.push(index);
    });

    const edges: LayoutEdge[] = [];
    let lane: number;
    let color: number;
    if (matching.length === 0) {
      // A branch tip that no lane waits for. It takes the leftmost free lane.
      lane = freeIndex(slots);
      color = claim(lane, commit.sha);
      slots[lane] = null;
    } else {
      lane = matching[0];
      color = slots[lane]!.color;
      for (const index of matching) {
        edges.push({ kind: 'top', from: index, to: lane, color: slots[index]!.color });
        slots[index] = null;
      }
    }
    slots.forEach((slot, index) => {
      if (slot) edges.push({ kind: 'pass', from: index, to: index, color: slot.color });
    });

    commit.parents.forEach((parent, position) => {
      const waiting = slots.findIndex((slot) => slot?.sha === parent);
      if (position === 0 && (waiting === -1 || waiting > lane)) {
        // The first parent keeps the lane and the colour, so a branch stays in its place. When a
        // lane further right waits for the same parent, both wait and meet there: the left one
        // wins, so the main line never shifts sideways.
        slots[lane] = { sha: parent, color };
        edges.push({ kind: 'bottom', from: lane, to: lane, color });
      } else if (position === 0) {
        // A lane to the left already waits for the parent. The branch ends here and bends into it.
        edges.push({ kind: 'bottom', from: lane, to: waiting, color });
      } else if (waiting !== -1) {
        // The merged branch is already a lane. The merge line bends into it in its colour.
        edges.push({ kind: 'bottom', from: lane, to: waiting, color: slots[waiting]!.color });
      } else {
        const index = freeIndex(slots);
        const parentColor = claim(index, parent);
        edges.push({ kind: 'bottom', from: lane, to: index, color: parentColor });
      }
    });

    while (slots.length > 0 && slots[slots.length - 1] === null) slots.pop();
    rows.push({
      lane,
      color,
      merge: commit.parents.length > 1,
      edges,
      laneCount: Math.max(before, slots.length, lane + 1)
    });
  }
  return { rows, state: { slots, nextColor } };
}

/** The widest row, in lanes. At least one. */
export function maxLanes(rows: LayoutRow[]) {
  return rows.reduce((widest, row) => Math.max(widest, row.laneCount), 1);
}
