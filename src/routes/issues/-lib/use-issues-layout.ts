import { useCallback, useMemo } from 'react';

import type { Issue, StatusCategory } from '@/lib/bindings.gen';
import { boardColumns, isColumnHidden, sharedProject } from '@/lib/issues-board';
import { childProgress, groupIssues } from '@/lib/issues-model';
import { useIssueOptions, useIssueParents } from '@/lib/issues-queries/detail';
import { buildTree, ancestorsOf } from '@/lib/issues-tree';
import { issueKey } from '@/lib/keys';

import { COPY } from '@/constants';

import { flatten } from '../-components/issue-list';
import type { IssuesState } from './use-issues-state';

export function useIssuesLayout({
  collapsed,
  layout,
  grouping,
  treeCollapsed,
  pins,
  loadParents,
  picked,
  allIssues,
  visible
}: {
  collapsed: IssuesState['collapsed'];
  layout: IssuesState['layout'];
  grouping: IssuesState['grouping'];
  treeCollapsed: IssuesState['treeCollapsed'];
  pins: IssuesState['pins'];
  loadParents: IssuesState['loadParents'];
  picked: IssuesState['picked'];
  allIssues: IssuesState['allIssues'];
  visible: IssuesState['visible'];
}) {
  const board = layout === 'board';
  const tree = !board && grouping === 'tree';
  const flat = !board && grouping === 'flat';
  const groups = useMemo(() => {
    const byStatus = groupIssues(visible);
    // A flat list is one group without a header, newest change first.
    return flat
      ? [
          {
            category: 'started' as StatusCategory,
            issues: byStatus
              .flatMap((group) => group.issues)
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
            state: null
          }
        ]
      : byStatus;
  }, [visible, flat]);
  const items = useMemo(() => flatten(groups, collapsed, !flat), [groups, collapsed, flat]);
  // Parents the list does not hold: from a cache at once, from the host after a click. They give
  // the tree its branches and every row and card its breadcrumb.
  const first = useIssueParents(visible, allIssues, loadParents);
  const second = useIssueParents(first.parents, [...allIssues, ...first.parents], loadParents);
  const third = useIssueParents(
    second.parents,
    [...allIssues, ...first.parents, ...second.parents],
    loadParents
  );
  const fetchedParents = useMemo(
    () => [...first.parents, ...second.parents, ...third.parents],
    [first.parents, second.parents, third.parents]
  );
  const unresolvedParents = first.unresolved + second.unresolved + third.unresolved;
  const known = useMemo(
    () => new Map([...fetchedParents, ...allIssues].map((issue) => [issueKey(issue), issue])),
    [fetchedParents, allIssues]
  );
  const parentsOf = useCallback((issue: Issue) => ancestorsOf(issue, known).reverse(), [known]);
  const collapsedBranches = useMemo(() => new Set(treeCollapsed), [treeCollapsed]);
  const treeRows = useMemo(
    () => (tree ? buildTree(visible, fetchedParents, collapsedBranches) : []),
    [tree, visible, fetchedParents, collapsedBranches]
  );
  // With one project on screen the columns are its own states. Otherwise they are the categories.
  const project = useMemo(() => sharedProject(visible), [visible]);
  const projectOptions = useIssueOptions(
    project?.instanceId ?? 0,
    project?.project ?? null,
    board && project !== null
  );
  const columns = useMemo(
    () => boardColumns(visible, COPY.issues.groups, project ? projectOptions.data : undefined),
    [visible, project, projectOptions.data]
  );
  // An empty column waits in the Hidden columns panel until it is shown by hand or gets a card.
  const onBoard = useMemo(
    () => columns.filter((column) => !isColumnHidden(column, pins)),
    [columns, pins]
  );
  const offBoard = useMemo(
    () => columns.filter((column) => isColumnHidden(column, pins)),
    [columns, pins]
  );
  const progress = useMemo(() => childProgress(allIssues), [allIssues]);
  // The keys walk the cards in the order they are on screen: column by column, or group by group.
  const order = useMemo(
    () =>
      board
        ? onBoard.flatMap((column) => column.issues)
        : tree
          ? treeRows.flatMap((row) => (row.type === 'issue' ? [row.issue] : []))
          : items.flatMap((item) => (item.type === 'issue' ? [item.issue] : [])),
    [board, onBoard, tree, treeRows, items]
  );
  const byKey = useMemo(
    () => new Map([...fetchedParents, ...allIssues].map((issue) => [issueKey(issue), issue])),
    [fetchedParents, allIssues]
  );
  // A row that left the list (filtered out, finished, deleted) cannot stay selected.
  const selected = useMemo(
    () => new Set([...picked].filter((key) => byKey.has(key))),
    [picked, byKey]
  );

  return {
    board,
    tree,
    flat,
    groups,
    first,
    second,
    third,
    fetchedParents,
    unresolvedParents,
    known,
    parentsOf,
    collapsedBranches,
    treeRows,
    project,
    onBoard,
    offBoard,
    progress,
    order,
    byKey,
    selected
  };
}

export type IssuesLayoutState = ReturnType<typeof useIssuesLayout>;
