import { useEffect } from 'react';

import { useHotkeys } from 'react-hotkeys-hook';

import { openCreateIssue } from '@/hooks/use-create-issue';
import { onKindRequest } from '@/lib/issue-kind-request';
import { issueKey } from '@/lib/keys';

import type { IssuesLayoutState } from './use-issues-layout';
import type { IssuesSelectionState } from './use-issues-selection';
import type { IssuesState } from './use-issues-state';

export function useIssuesKeys({
  keys,
  setLayout,
  creating,
  showDeleted,
  peeking,
  setPeeking,
  setFilterOpen,
  setSelected,
  editingKey,
  setEditingKey,
  picker,
  searchRef,
  allIssues,
  list,
  deletion,
  focus,
  board,
  tree,
  order,
  selected,
  focusedIssue,
  selectedIssues,
  open,
  move,
  moveColumn,
  toggleSelect,
  expandAll,
  stepTree,
  pickFromKey
}: {
  keys: IssuesState['keys'];
  setLayout: IssuesState['setLayout'];
  creating: IssuesState['creating'];
  showDeleted: IssuesState['showDeleted'];
  peeking: IssuesState['peeking'];
  setPeeking: IssuesState['setPeeking'];
  setFilterOpen: IssuesState['setFilterOpen'];
  setSelected: IssuesState['setSelected'];
  editingKey: IssuesState['editingKey'];
  setEditingKey: IssuesState['setEditingKey'];
  picker: IssuesState['picker'];
  searchRef: IssuesState['searchRef'];
  allIssues: IssuesState['allIssues'];
  list: IssuesState['list'];
  deletion: IssuesState['deletion'];
  focus: IssuesState['focus'];
  board: IssuesLayoutState['board'];
  tree: IssuesLayoutState['tree'];
  order: IssuesLayoutState['order'];
  selected: IssuesLayoutState['selected'];
  focusedIssue: IssuesSelectionState['focusedIssue'];
  selectedIssues: IssuesSelectionState['selectedIssues'];
  open: IssuesSelectionState['open'];
  move: IssuesSelectionState['move'];
  moveColumn: IssuesSelectionState['moveColumn'];
  toggleSelect: IssuesSelectionState['toggleSelect'];
  expandAll: IssuesSelectionState['expandAll'];
  stepTree: IssuesSelectionState['stepTree'];
  pickFromKey: IssuesSelectionState['pickFromKey'];
}) {
  const idle =
    picker === null && editingKey === null && !creating && !deletion.open && !showDeleted;
  const whenIdle = { enabled: idle, preventDefault: true };
  useHotkeys(`${keys('issueNext')},down`, () => move(1), whenIdle);
  useHotkeys(`${keys('issuePrev')},up`, () => move(-1), whenIdle);
  useHotkeys(
    'enter',
    (event) => {
      // A focused button or link keeps its own Enter.
      if ((event.target as HTMLElement | null)?.closest('button,a,[role=radio],[role=menuitem]'))
        return;
      if (focusedIssue) open(focusedIssue);
    },
    { enabled: idle }
  );
  useHotkeys(
    keys('issueSelect'),
    () => focusedIssue && toggleSelect(focusedIssue, 'toggle'),
    whenIdle
  );
  useHotkeys(
    keys('issueCreate'),
    () => openCreateIssue({ instanceId: focus || undefined }),
    whenIdle
  );
  useHotkeys(keys('issueView'), () => setLayout(board ? 'list' : 'board'), whenIdle);
  useHotkeys('right', () => stepTree(1), { ...whenIdle, enabled: idle && tree });
  useHotkeys('left', () => stepTree(-1), { ...whenIdle, enabled: idle && tree });
  useHotkeys('*,shift+8', expandAll, { ...whenIdle, enabled: idle && tree });
  useHotkeys(keys('issueLeft'), () => moveColumn(-1), { ...whenIdle, enabled: idle && board });
  useHotkeys(keys('issueRight'), () => moveColumn(1), { ...whenIdle, enabled: idle && board });
  useHotkeys('left', () => moveColumn(-1), { ...whenIdle, enabled: idle && board });
  useHotkeys('right', () => moveColumn(1), { ...whenIdle, enabled: idle && board });
  useHotkeys(keys('issueStatus'), () => pickFromKey('status'), whenIdle);
  useHotkeys(keys('issueAssign'), () => pickFromKey('assignee'), whenIdle);
  useHotkeys(keys('issuePriority'), () => pickFromKey('priority'), whenIdle);
  useHotkeys(keys('issueLabels'), () => pickFromKey('labels'), whenIdle);
  useHotkeys(keys('issueKind'), () => pickFromKey('kind'), whenIdle);
  useEffect(() => onKindRequest(() => pickFromKey('kind')), [pickFromKey]);
  useHotkeys(
    keys('issueEdit'),
    () => focusedIssue && setEditingKey(issueKey(focusedIssue)),
    whenIdle
  );
  // With rows selected the key deletes all of them. Otherwise it deletes the row with the focus.
  const deleteFromKey = () => {
    const targets = selected.size > 0 ? selectedIssues : focusedIssue ? [focusedIssue] : [];
    deletion.ask(targets, allIssues);
  };
  useHotkeys(`${keys('issueDelete')},backspace`, deleteFromKey, whenIdle);
  useHotkeys(keys('issueSearch'), () => searchRef.current?.focus(), whenIdle);
  useHotkeys(keys('issueFilter'), () => setFilterOpen(true), whenIdle);
  useHotkeys(keys('issueRefresh'), () => void list.refresh(), whenIdle);
  useHotkeys(
    keys('issuePeek'),
    () => setPeeking((open) => !open && focusedIssue !== null),
    whenIdle
  );
  // Escape closes the preview first, and only then clears a selection.
  useHotkeys('esc', () => setPeeking(false), { enabled: idle && peeking });
  useHotkeys('mod+a', () => setSelected(new Set(order.map(issueKey))), {
    enabled: idle && order.length > 0,
    preventDefault: true
  });
  useHotkeys('esc', () => setSelected(new Set()), {
    enabled: idle && !peeking && selected.size > 0
  });

  return { idle };
}

export type IssuesKeysState = ReturnType<typeof useIssuesKeys>;
