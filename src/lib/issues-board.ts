import type { Issue, IssueOptions, IssueState, StatusCategory } from '@/lib/bindings.gen';
import { firstStateOf, statesOfKind } from '@/lib/issues-model';

/** The order of a board, left to right: where work starts to where it ends. */
export const BOARD_ORDER: StatusCategory[] = ['backlog', 'todo', 'started', 'done', 'canceled'];

/** Where a card or a row can be dropped to change its status. */
export type DropTarget = {
  /** The id of the drop zone. It carries the category and the exact state, if any. */
  id: string;
  category: StatusCategory;
  /** The host's own state, when the zone stands for one state. `null` stands for a whole category. */
  state: string | null;
  /** What the zone is called on screen. */
  name: string;
};

export type BoardColumn = DropTarget & { issues: Issue[] };

export const dropId = (category: StatusCategory, state: string | null) =>
  `drop:${category}:${state ?? ''}`;

/** The account and project every issue belongs to, or `null` when they come from more than one. */
export function sharedProject(issues: Issue[]): { instanceId: number; project: string } | null {
  const first = issues[0];
  if (!first) return null;
  const same = issues.every(
    (issue) => issue.instanceId === first.instanceId && issue.project === first.project
  );
  return same ? { instanceId: first.instanceId, project: first.project } : null;
}

/** The states of a whole project in process order, each name once. A kind that lacks one skips it. */
export function processStates(options: IssueOptions | undefined): IssueState[] {
  const seen = new Set<string>();
  const states: IssueState[] = [];
  for (const entry of options?.statesByKind ?? []) {
    for (const state of entry.states) {
      if (seen.has(state.name)) continue;
      seen.add(state.name);
      states.push(state);
    }
  }
  // Stable, so the host's order holds inside a category.
  return states
    .map((state, index) => ({ state, index }))
    .sort(
      (a, b) =>
        BOARD_ORDER.indexOf(a.state.category) - BOARD_ORDER.indexOf(b.state.category) ||
        a.index - b.index
    )
    .map(({ state }) => state);
}

const newestFirst = (a: Issue, b: Issue) => b.updatedAt.localeCompare(a.updatedAt);

/**
 * The columns of a board. With the options of one project the columns are its own states in
 * process order, and a state the options do not know gets a column of its own after its category.
 * Without them the columns are the five status categories.
 */
export function boardColumns(
  issues: Issue[],
  names: { [K in StatusCategory]: string },
  options?: IssueOptions
): BoardColumn[] {
  const states = processStates(options);
  const columns: BoardColumn[] = [];
  if (states.length === 0) {
    for (const category of BOARD_ORDER) {
      columns.push({
        id: dropId(category, null),
        category,
        state: null,
        name: names[category],
        issues: issues.filter((issue) => issue.category === category).sort(newestFirst)
      });
    }
    return columns;
  }
  const known = new Set(states.map((state) => state.name));
  const all = [...states];
  for (const issue of issues) {
    if (known.has(issue.state)) continue;
    known.add(issue.state);
    // After the last column of the same category, so the order of the process holds.
    const after = all.map((state) => state.category).lastIndexOf(issue.category);
    all.splice(after + 1, 0, { name: issue.state, category: issue.category });
  }
  for (const state of all) {
    columns.push({
      id: dropId(state.category, state.name),
      category: state.category,
      state: state.name,
      name: state.name,
      issues: issues.filter((issue) => issue.state === state.name).sort(newestFirst)
    });
  }
  return columns;
}

/** The target of a status group in the list: the group stands for its category. */
export function categoryTarget(
  category: StatusCategory,
  names: { [K in StatusCategory]: string }
): DropTarget {
  return { id: dropId(category, null), category, state: null, name: names[category] };
}

/** Whether an issue is in the status a target stands for already. */
export function isInTarget(issue: Issue, target: DropTarget) {
  return target.state !== null ? issue.state === target.state : issue.category === target.category;
}

/**
 * The state an issue takes when it is dropped on a target, or `null` when its kind has none there.
 * A whole category means the first state of that category for this kind. A kind that has no states
 * loaded yet cannot move.
 */
export function stateForDrop(
  issue: Issue,
  target: DropTarget,
  options: IssueOptions | undefined
): IssueState | null {
  const states = statesOfKind(options, issue.kind);
  if (target.state !== null) return states.find((state) => state.name === target.state) ?? null;
  return firstStateOf(states, target.category);
}

/** One key for the options of one project, for a map of loaded options. */
export const optionsKey = (issue: Pick<Issue, 'instanceId' | 'project'>) =>
  `${issue.instanceId}:${issue.project}`;

/** Whether a column lives in the Hidden columns panel: pinned by hand, or empty and not pinned. */
export const isColumnHidden = (column: BoardColumn, pinned: Record<string, boolean>) =>
  pinned[column.id] ?? column.issues.length === 0;

/**
 * The pins after a column is shown or hidden by hand. A pin that says what the column would do on
 * its own is dropped, so a column that fills up later still appears without a leftover pin.
 */
export function pinColumn(
  pinned: Record<string, boolean>,
  column: BoardColumn,
  hide: boolean
): Record<string, boolean> {
  const next = { ...pinned };
  if (hide === (column.issues.length === 0)) delete next[column.id];
  else next[column.id] = hide;
  return next;
}
