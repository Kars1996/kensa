import { useEffect } from 'react';

import type { Issue, StatusCategory } from '@/lib/bindings.gen';
import { viewIsFiltered, type SelectMode } from '@/lib/issues-model';
import { branchKeys, wouldLoop } from '@/lib/issues-tree';
import { issueKey } from '@/lib/keys';

import { COPY } from '@/constants';
import { DEFAULT_ISSUES_VIEW, type IssuesView } from '@/constants/settings';

import { listMemory } from '../-components/issue-list';
import { type PickerKind } from '../-components/issue-picker';
import { rowId } from '../-components/issue-row';
import type { IssuesLayoutState } from './use-issues-layout';
import type { IssuesState } from './use-issues-state';

export function useIssuesSelection({
  navigate,
  setView,
  view,
  collapsed,
  setCollapsed,
  treeCollapsed,
  setTreeCollapsed,
  update,
  query,
  setQuery,
  setUndo,
  focusedKey,
  setFocusedKey,
  setSelected,
  setPicker,
  scroller,
  anchorKeyRef,
  undoCountRef,
  visible,
  fetchedParents,
  known,
  collapsedBranches,
  treeRows,
  onBoard,
  order,
  byKey,
  selected
}: {
  navigate: IssuesState['navigate'];
  setView: IssuesState['setView'];
  view: IssuesState['view'];
  collapsed: IssuesState['collapsed'];
  setCollapsed: IssuesState['setCollapsed'];
  treeCollapsed: IssuesState['treeCollapsed'];
  setTreeCollapsed: IssuesState['setTreeCollapsed'];
  update: IssuesState['update'];
  query: IssuesState['query'];
  setQuery: IssuesState['setQuery'];
  setUndo: IssuesState['setUndo'];
  focusedKey: IssuesState['focusedKey'];
  setFocusedKey: IssuesState['setFocusedKey'];
  setSelected: IssuesState['setSelected'];
  setPicker: IssuesState['setPicker'];
  scroller: IssuesState['scroller'];
  anchorKeyRef: IssuesState['anchorKeyRef'];
  undoCountRef: IssuesState['undoCountRef'];
  visible: IssuesState['visible'];
  fetchedParents: IssuesLayoutState['fetchedParents'];
  known: IssuesLayoutState['known'];
  collapsedBranches: IssuesLayoutState['collapsedBranches'];
  treeRows: IssuesLayoutState['treeRows'];
  onBoard: IssuesLayoutState['onBoard'];
  order: IssuesLayoutState['order'];
  byKey: IssuesLayoutState['byKey'];
  selected: IssuesLayoutState['selected'];
}) {
  const resolve = (keysToFind: string[]) => keysToFind.flatMap((key) => byKey.get(key) ?? []);

  // The first row has the focus until a key or the pointer says otherwise.
  const effectiveFocus =
    focusedKey !== null && order.some((issue) => issueKey(issue) === focusedKey)
      ? focusedKey
      : order[0]
        ? issueKey(order[0])
        : null;
  const focusedIssue = effectiveFocus ? (byKey.get(effectiveFocus) ?? null) : null;
  const selectedIssues = resolve([...selected]);

  useEffect(() => {
    listMemory.focusedKey = focusedKey;
    listMemory.selected = [...selected];
  }, [focusedKey, selected]);
  const changeView = (next: IssuesView) => setView(next);
  const clearFilters = () => {
    setQuery('');
    setView({ ...DEFAULT_ISSUES_VIEW, scope: view.scope, showClosed: view.showClosed });
  };
  const filtered = viewIsFiltered(view) || view.savedQuery !== null || query.trim() !== '';

  const open = (issue: Issue) =>
    void navigate({
      to: '/issues/$instance/$id',
      params: { instance: String(issue.instanceId), id: String(issue.id) }
    });
  const move = (delta: number) => {
    if (order.length === 0) return;
    const index = order.findIndex((issue) => issueKey(issue) === effectiveFocus);
    const next = Math.min(order.length - 1, Math.max(0, index + delta));
    setFocusedKey(issueKey(order[next]));
  };
  // Sideways on the board: the next column that shows cards, on the same row or the last one.
  const moveColumn = (direction: -1 | 1) => {
    if (!effectiveFocus) return;
    const shown = onBoard.filter((column) => column.issues.length > 0);
    const from = shown.findIndex((column) =>
      column.issues.some((issue) => issueKey(issue) === effectiveFocus)
    );
    const target = from < 0 ? undefined : shown[from + direction];
    if (!target) return;
    const row = shown[from].issues.findIndex((issue) => issueKey(issue) === effectiveFocus);
    setFocusedKey(issueKey(target.issues[Math.min(row, target.issues.length - 1)]));
  };
  const toggleSelect = (issue: Issue, mode: SelectMode) => {
    const key = issueKey(issue);
    setSelected((current) => {
      const next = new Set(current);
      if (mode === 'range' && anchorKeyRef.current) {
        const from = order.findIndex((item) => issueKey(item) === anchorKeyRef.current);
        const to = order.findIndex((item) => issueKey(item) === key);
        if (from >= 0 && to >= 0) {
          for (const item of order.slice(Math.min(from, to), Math.max(from, to) + 1)) {
            next.add(issueKey(item));
          }
          return next;
        }
      }
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    anchorKeyRef.current = key;
  };
  const toggleGroup = (category: StatusCategory) =>
    setCollapsed(
      collapsed.includes(category)
        ? collapsed.filter((item) => item !== category)
        : [...collapsed, category]
    );

  const toggleBranch = (issue: Issue) => {
    const key = issueKey(issue);
    setTreeCollapsed(
      collapsedBranches.has(key)
        ? treeCollapsed.filter((item) => item !== key)
        : [...treeCollapsed, key]
    );
  };
  const expandAll = () => setTreeCollapsed([]);
  const collapseAll = () => setTreeCollapsed(branchKeys(visible, fetchedParents));
  // Right opens a branch, and again goes to its first child. Left closes it, and again goes up.
  const stepTree = (direction: 1 | -1) => {
    const at = treeRows.findIndex(
      (row) => row.type === 'issue' && issueKey(row.issue) === effectiveFocus
    );
    const row = treeRows[at];
    if (!row || row.type !== 'issue') return;
    if (direction === 1) {
      if (!row.expandable) return;
      if (!row.expanded) return toggleBranch(row.issue);
      const child = treeRows[at + 1];
      if (child?.type === 'issue') setFocusedKey(issueKey(child.issue));
      return;
    }
    if (row.expanded) return toggleBranch(row.issue);
    for (let index = at - 1; index >= 0; index -= 1) {
      const above = treeRows[index];
      if (above.type === 'issue' && above.depth < row.depth) {
        setFocusedKey(issueKey(above.issue));
        return;
      }
    }
  };

  // A new parent for some issues, or none. It shows at once, and the undo line takes it back.
  const reparent = (targets: Issue[], parent: Issue | null) => {
    const movable = targets.filter((issue) =>
      parent === null
        ? issue.parentId !== null
        : issue.instanceId === parent.instanceId &&
          issue.parentId !== parent.id &&
          !wouldLoop(issue, parent, known)
    );
    if (movable.length === 0) {
      if (parent && targets.some((issue) => wouldLoop(issue, parent, known))) {
        setUndo({
          id: (undoCountRef.current += 1),
          text: COPY.issues.tree.loop,
          run: () => undefined
        });
      }
      return;
    }
    const send = (issue: Issue, next: number | null) =>
      update.mutate({
        issue,
        patch: { parentId: next === null ? { op: 'clear' } : { op: 'set', value: next } },
        change: { parentId: next }
      });
    for (const issue of movable) send(issue, parent?.id ?? null);
    setUndo({
      id: (undoCountRef.current += 1),
      text: parent
        ? COPY.issues.tree.moved(movable.length, parent.key)
        : COPY.issues.tree.detached(movable.length),
      run: () => {
        for (const issue of movable) {
          send({ ...issue, parentId: parent?.id ?? null }, issue.parentId);
        }
      }
    });
  };

  const openPicker = (kind: PickerKind, targetKeys: string[], anchor: HTMLElement | null) => {
    const element = anchor ?? scroller;
    if (!element || targetKeys.length === 0) return;
    setPicker({ kind, keys: targetKeys, anchor: element });
  };
  // With rows selected a key works on all of them. Otherwise it works on the row with the focus.
  const pickFromKey = (kind: PickerKind) => {
    if (selected.size > 0) {
      const first = selectedIssues[0];
      openPicker(kind, [...selected], first ? document.getElementById(rowId(first)) : null);
    } else if (focusedIssue) {
      openPicker(kind, [issueKey(focusedIssue)], document.getElementById(rowId(focusedIssue)));
    }
  };

  return {
    resolve,
    effectiveFocus,
    focusedIssue,
    selectedIssues,
    changeView,
    clearFilters,
    filtered,
    open,
    move,
    moveColumn,
    toggleSelect,
    toggleGroup,
    toggleBranch,
    expandAll,
    collapseAll,
    stepTree,
    reparent,
    openPicker,
    pickFromKey
  };
}

export type IssuesSelectionState = ReturnType<typeof useIssuesSelection>;
