// Only type imports from the app and one relative file, so `node --test` can read this file too.
import type { Issue } from '@/lib/bindings.gen';

import { kindLevel } from './issue-kind.ts';

const keyOf = (issue: Pick<Issue, 'instanceId' | 'id'>) => `${issue.instanceId}:${issue.id}`;
const parentKeyOf = (issue: Issue) =>
  issue.parentId === null ? null : keyOf({ instanceId: issue.instanceId, id: issue.parentId });

export type TreeRow =
  | { type: 'group'; id: 'unparented'; count: number }
  | {
      type: 'issue';
      issue: Issue;
      depth: number;
      /** The issue has children among the rows that are loaded. */
      expandable: boolean;
      expanded: boolean;
      /** A parent that was fetched for the tree and does not match the filters itself. */
      context: boolean;
    };

/** The group of an Azure backlog for work with no parent: a story, task or bug on its own. */
export const UNPARENTED = 'unparented' as const;

/** Epics first, then features, stories, and tasks and bugs; newest change first inside a level. */
const byLevel = (a: Issue, b: Issue) =>
  kindLevel(a.kind) - kindLevel(b.kind) || b.updatedAt.localeCompare(a.updatedAt);

/**
 * The rows of a parent tree. The loaded issues are nested under their parents, and a parent that
 * is not in the list but was fetched (`parents`) is added as a dimmed row, so a task never floats
 * with no context. An issue whose parent is not known yet is a root. A lone story, task or bug
 * with no parent and no children goes in the Unparented group at the end, as in Azure Boards.
 * A branch in `collapsed` hides its children.
 */
export function buildTree(
  issues: Issue[],
  parents: Issue[],
  collapsed: ReadonlySet<string>
): TreeRow[] {
  const shown = new Set(issues.map(keyOf));
  const all = new Map<string, Issue>();
  for (const issue of [...parents, ...issues]) all.set(keyOf(issue), issue);
  const children = new Map<string, Issue[]>();
  const roots: Issue[] = [];
  for (const issue of all.values()) {
    const parent = parentKeyOf(issue);
    if (parent !== null && all.has(parent) && parent !== keyOf(issue)) {
      children.set(parent, [...(children.get(parent) ?? []), issue]);
    } else {
      roots.push(issue);
    }
  }
  const lone = (issue: Issue) =>
    issue.parentId === null && !children.has(keyOf(issue)) && kindLevel(issue.kind) >= 2;
  const rows: TreeRow[] = [];
  const seen = new Set<string>();
  const visit = (issue: Issue, depth: number) => {
    const key = keyOf(issue);
    if (seen.has(key)) return;
    seen.add(key);
    const kids = (children.get(key) ?? []).sort(byLevel);
    const expanded = !collapsed.has(key);
    rows.push({
      type: 'issue',
      issue,
      depth,
      expandable: kids.length > 0,
      expanded: kids.length > 0 && expanded,
      context: !shown.has(key)
    });
    if (expanded) for (const kid of kids) visit(kid, depth + 1);
  };
  const sorted = roots.sort(byLevel);
  for (const root of sorted.filter((issue) => !lone(issue))) visit(root, 0);
  const alone = sorted.filter(lone);
  if (alone.length > 0) {
    rows.push({ type: 'group', id: UNPARENTED, count: alone.length });
    for (const issue of alone) visit(issue, 0);
  }
  return rows;
}

/** The keys of every issue that has children in these rows, for "expand all" and "collapse all". */
export function branchKeys(issues: Issue[], parents: Issue[]): string[] {
  const all = new Set([...parents, ...issues].map(keyOf));
  const found = new Set<string>();
  for (const issue of [...parents, ...issues]) {
    const parent = parentKeyOf(issue);
    if (parent !== null && all.has(parent)) found.add(parent);
  }
  return [...found];
}

/** The parents of an issue from the nearest up, among the issues that are known. */
export function ancestorsOf(issue: Issue, known: Map<string, Issue>): Issue[] {
  const chain: Issue[] = [];
  let next = parentKeyOf(issue);
  while (next !== null && chain.length < 8) {
    const parent = known.get(next);
    if (!parent || chain.includes(parent)) break;
    chain.push(parent);
    next = parentKeyOf(parent);
  }
  return chain;
}

/** Whether `candidate` is the issue itself or sits below it, so it cannot become its parent. */
export function wouldLoop(issue: Issue, candidate: Issue, known: Map<string, Issue>) {
  if (keyOf(issue) === keyOf(candidate)) return true;
  return ancestorsOf(candidate, known).some((parent) => keyOf(parent) === keyOf(issue));
}

/** The parents that the loaded issues name and the loaded issues do not hold. */
export function missingParents(
  issues: Issue[],
  known: Issue[]
): Array<{ instanceId: number; id: number }> {
  const have = new Set(known.map(keyOf));
  const found = new Map<string, { instanceId: number; id: number }>();
  for (const issue of issues) {
    const key = parentKeyOf(issue);
    if (key === null || have.has(key) || found.has(key)) continue;
    found.set(key, { instanceId: issue.instanceId, id: issue.parentId as number });
  }
  return [...found.values()];
}
