import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import { AnimatePresence } from 'motion/react';
import { useHotkeys } from 'react-hotkeys-hook';
import { FaPlus } from 'react-icons/fa';

import { Kbd } from '@/components/global/kbd';
import { RowMenu, type MenuEntry } from '@/components/global/row-menu';
import { Segmented } from '@/components/global/segmented';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { openCreateIssue, useCreateIssueState } from '@/hooks/use-create-issue';
import { useDebounced } from '@/hooks/use-debounced';
import { openHandover } from '@/hooks/use-handover';
import { useSetting } from '@/hooks/use-setting';
import { openWorkFlow } from '@/hooks/use-work-flow';
import { issueKey } from '@/lib/keys';
import type { Issue, StatusCategory } from '@/lib/bindings.gen';
import { hostOf, hostTitle } from '@/lib/hosts';
import { describeError } from '@/lib/ipc';
import { boardColumns, isColumnHidden, pinColumn, sharedProject } from '@/lib/issues-board';
import { completeView } from '@/lib/issues-filter';
import {
  childProgress,
  CLOSED_CATEGORIES,
  groupIssues,
  matchesQuery,
  matchesView,
  viewIsFiltered,
  type SelectMode
} from '@/lib/issues-model';
import { isUnsupported, useIssueFixtures } from '@/lib/issues-queries/core';
import { useIssueActions } from '@/lib/issues-queries/mutations';
import { useIssueList } from '@/lib/issues-queries/list';
import { useIssueOptions, useIssueParents } from '@/lib/issues-queries/detail';
import { useIssueRequests } from '@/lib/issues-queries/requests';
import { unresolvedCount } from '@/lib/issues-requests';
import { branchKeys, buildTree, ancestorsOf, wouldLoop } from '@/lib/issues-tree';
import { useShortcuts } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY, WORK_COPY } from '@/constants';
import { DEFAULT_ISSUES_VIEW, type IssuesView } from '@/constants/settings';

import { FixturesButton } from './-components/fixtures-button';
import { BoardMoveKeys, BoardSkeleton, IssueBoard } from './-components/issue-board';
import { BoardOverlay } from './-components/board-card';
import { RecentlyDeleted, useDeleteFlow } from './-components/issue-delete';
import { FilterChips, FilterMenu } from './-components/issue-filter-menu';
import {
  ClosedToggle,
  DisplayMenu,
  GroupingMenu,
  ScopeSwitch,
  ViewsMenu,
  ViewSwitch
} from './-components/issue-filters';
import {
  flatten,
  IssueList,
  IssueListSkeleton,
  listMemory,
  ListOverlay
} from './-components/issue-list';
import { ListSync, LoadMore, RefreshButton } from './-components/issue-list-status';
import { ParentsContext } from './-components/issue-parents';
import { IssuePeek } from './-components/issue-peek';
import { AnchoredPicker, type PickerKind, type PickerRequest } from './-components/issue-picker';
import { rowId } from './-components/issue-row';
import { EmptyState, ErrorState, NoHostState } from './-components/issue-states';
import { IssueTree } from './-components/issue-tree';
import { RequestsContext } from './-components/request-chip';
import { IssueSelectionBar } from './-components/selection-bar';
import { StatusDrag } from './-components/status-drag';
import { UndoBar, type UndoRequest } from './-components/undo-bar';

export const Route = createFileRoute('/issues/')({ component: IssuesPage });

/** The "open as" settings apply once each time Kensa starts. After that the last choice stays. */
let startupApplied = false;

/** Choose one account's issues, or all of them. It is only there with two or more accounts. */
function HostSwitch({
  instances,
  value,
  onChange
}: {
  instances: Array<{ id: number; kind: string; baseUrl: string; username: string }>;
  value: number;
  onChange: (id: number) => void;
}) {
  if (instances.length < 2) return null;
  return (
    <Segmented
      value={String(value)}
      onChange={(next) => onChange(Number(next))}
      options={[
        { value: '0', label: COPY.focus.everything },
        ...instances.map((instance) => ({
          value: String(instance.id),
          label: hostTitle(instance),
          title: `@${instance.username}`
        }))
      ]}
    />
  );
}

function IssuesPage() {
  const copy = COPY.issues;
  const navigate = useNavigate();
  const { keys, label } = useShortcuts();
  const fixtures = useIssueFixtures();
  const [storedView, setView] = useSetting('issuesView');
  // A view saved before a filter existed has no value for it.
  const view = completeView(storedView);
  const [collapsed, setCollapsed] = useSetting('issuesCollapsed');
  const [layout, setLayout] = useSetting('issuesLayout');
  const [grouping, setGrouping] = useSetting('issuesGrouping');
  const [treeCollapsed, setTreeCollapsed] = useSetting('issuesTreeCollapsed');
  const [pins, setPins] = useSetting('issuesBoardHidden');
  const [panelOpen, setPanelOpen] = useSetting('issuesHiddenPanel');
  const [saved, setSaved] = useSetting('issuesSavedViews');
  const [storedFocus, setStoredFocus] = useSetting('focusInstance');
  const { update } = useIssueActions();
  const { open: creating } = useCreateIssueState();
  const [openAs] = useSetting('issuesOpenAs');
  const [openScope] = useSetting('issuesOpenScope');
  const [openClosed] = useSetting('issuesOpenClosed');
  const [showDeleted, setShowDeleted] = useState(false);

  const [query, setQuery] = useState('');
  // The loaded rows are filtered at once. A long list also asks the host once typing pauses.
  const hostQuery = useDebounced(query, 350);
  const [peeking, setPeeking] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [loadParents, setLoadParents] = useState(false);
  const [undo, setUndo] = useState<UndoRequest | null>(null);
  const [focusedKey, setFocusedKey] = useState<string | null>(listMemory.focusedKey);
  const [picked, setSelected] = useState<Set<string>>(() => new Set(listMemory.selected));
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [picker, setPicker] = useState<PickerRequest | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const anchorKey = useRef<string | null>(null);
  const undoCount = useRef(0);

  const rawList = useIssueList(view.scope, view.showClosed, 0, { view, query: hostQuery });
  // The rows with the state of their pull requests refined from what is known without the host.
  const requests = useIssueRequests(rawList.issues);
  const allIssues = requests.issues;
  const list = { ...rawList, issues: allIssues };
  const requestsApi = useMemo(
    () => ({ known: requests.known, load: requests.load, loading: requests.loading }),
    [requests.known, requests.load, requests.loading]
  );
  const deletion = useDeleteFlow();
  useEffect(() => {
    if (startupApplied) return;
    startupApplied = true;
    if (openAs === 'board') setLayout('board');
    else if (openAs !== 'last') {
      setLayout('list');
      setGrouping(openAs === 'tree' ? 'tree' : 'status');
    }
    if (openScope !== 'last' || openClosed !== 'last') {
      setView({
        ...view,
        scope: openScope === 'last' ? view.scope : openScope,
        showClosed: openClosed === 'last' ? view.showClosed : openClosed === 'show'
      });
    }
    // Only the first visit of a session reads these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const focus = list.instances.some((instance) => instance.id === storedFocus) ? storedFocus : 0;
  const scoped = useMemo(
    () =>
      allIssues.filter(
        (issue) =>
          (focus === 0 || issue.instanceId === focus) &&
          (view.showClosed || !CLOSED_CATEGORIES.includes(issue.category))
      ),
    [allIssues, focus, view.showClosed]
  );
  const visible = useMemo(
    () => scoped.filter((issue) => matchesView(issue, view) && matchesQuery(issue, query)),
    [scoped, view, query]
  );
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
  const filtered = viewIsFiltered(view) || query.trim() !== '';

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
      if (mode === 'range' && anchorKey.current) {
        const from = order.findIndex((item) => issueKey(item) === anchorKey.current);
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
    anchorKey.current = key;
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
          id: (undoCount.current += 1),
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
      id: (undoCount.current += 1),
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

  const menuItems = (issue: Issue): MenuEntry[] => {
    const key = issueKey(issue);
    const targets = selected.has(key) && selected.size > 1 ? [...selected] : [key];
    // The context menu gives focus back as it closes, so the picker waits a moment to keep its own.
    const pick = (kind: PickerKind) => () =>
      window.setTimeout(() => openPicker(kind, targets, document.getElementById(rowId(issue))), 60);
    return [
      { label: copy.row.open, onSelect: () => open(issue) },
      {
        label: WORK_COPY.workOn,
        onSelect: () =>
          openWorkFlow({
            kind: 'issue',
            instanceId: issue.instanceId,
            id: issue.id,
            key: issue.key,
            title: issue.title,
            issueKind: issue.kind,
            project: issue.project
          })
      },
      {
        label: WORK_COPY.handover,
        onSelect: () => openHandover({ kind: 'issue', instanceId: issue.instanceId, id: issue.id })
      },
      'separator',
      { label: copy.row.status, shortcut: label('issueStatus'), onSelect: pick('status') },
      { label: copy.row.assignee, shortcut: label('issueAssign'), onSelect: pick('assignee') },
      { label: copy.row.priority, shortcut: label('issuePriority'), onSelect: pick('priority') },
      { label: copy.row.labels, shortcut: label('issueLabels'), onSelect: pick('labels') },
      { label: copy.row.edit, shortcut: label('issueEdit'), onSelect: () => setEditingKey(key) },
      { label: COPY.issues.tree.setParent, onSelect: pick('parent') },
      {
        label: COPY.issues.tree.removeParent,
        hidden: issue.parentId === null,
        onSelect: () =>
          reparent(
            targets.flatMap((target) => byKey.get(target) ?? []),
            null
          )
      },
      {
        label: selected.has(key) ? copy.row.unselect : copy.row.select,
        shortcut: label('issueSelect'),
        onSelect: () => toggleSelect(issue, 'toggle')
      },
      'separator',
      {
        label: copy.row.delete,
        shortcut: label('issueDelete'),
        destructive: true,
        onSelect: () =>
          deletion.ask(
            targets.flatMap((target) => byKey.get(target) ?? []),
            allIssues
          )
      },
      'separator',
      { label: copy.row.web, onSelect: () => void openUrl(issue.webUrl) },
      {
        label: copy.row.copyLink,
        onSelect: () => void navigator.clipboard.writeText(issue.webUrl)
      },
      { label: copy.row.copyKey, onSelect: () => void navigator.clipboard.writeText(issue.key) },
      { label: copy.row.copyTitle, onSelect: () => void navigator.clipboard.writeText(issue.title) }
    ];
  };

  const saveView = (name: string) => setSaved([...saved, { id: `${Date.now()}`, name, view }]);

  const failure = list.failures[0];
  const peekIssue = peeking ? focusedIssue : null;
  const allFailed = list.failures.length > 0 && list.answered === 0;
  const body = (() => {
    if (list.loaded && list.instances.length === 0) {
      return <NoHostState fixtures={<FixturesButton />} />;
    }
    if (!list.loaded || (list.pending && !allFailed)) {
      return board ? <BoardSkeleton /> : <IssueListSkeleton />;
    }
    if (allFailed && failure) {
      const unsupported = isUnsupported(failure.error);
      return (
        <ErrorState
          unsupportedHost={unsupported ? hostOf(failure.instance).label : null}
          message={describeError(failure.error)}
          onRetry={() => void list.refresh()}
          extra={<FixturesButton />}
        />
      );
    }
    if (visible.length === 0) {
      return (
        <EmptyState
          filtered={filtered || scoped.length > 0}
          scope={view.scope}
          onClear={clearFilters}
          onCreate={() => openCreateIssue({ instanceId: focus || undefined })}
        />
      );
    }
    const renderMenu = (issue: Issue, children: React.ReactNode) => (
      <RowMenu className='block' items={() => menuItems(issue)}>
        {children}
      </RowMenu>
    );
    const onPick = (issue: Issue, kind: PickerKind, anchor: HTMLElement) => {
      const key = issueKey(issue);
      openPicker(kind, selected.has(key) ? [...selected] : [key], anchor);
    };
    const onRename = (issue: Issue, title: string | null) => {
      setEditingKey(null);
      if (title) update.mutate({ issue, patch: { title }, change: { title } });
    };
    if (board) {
      return (
        <IssueBoard
          columns={onBoard}
          hiddenColumns={offBoard}
          panelOpen={panelOpen}
          focusedKey={effectiveFocus}
          selected={selected}
          editingKey={editingKey}
          me={list.me}
          showClosed={view.showClosed}
          onHide={(column) => setPins(pinColumn(pins, column, true))}
          onShow={(column) => setPins(pinColumn(pins, column, false))}
          onTogglePanel={() => setPanelOpen(!panelOpen)}
          onCreateIn={(column) =>
            openCreateIssue({
              category: column.category,
              state: column.state ?? undefined,
              instanceId: project?.instanceId ?? (focus || undefined),
              project: project?.project
            })
          }
          onOpen={open}
          onSelect={toggleSelect}
          onFocus={(issue) => setFocusedKey(issueKey(issue))}
          onPick={onPick}
          onRename={onRename}
          renderMenu={renderMenu}
        />
      );
    }
    if (tree) {
      return (
        <>
          <IssueTree
            rows={treeRows}
            scroller={scroller}
            focusedKey={effectiveFocus}
            selected={selected}
            editingKey={editingKey}
            me={list.me}
            progress={progress}
            onToggle={toggleBranch}
            onOpen={open}
            onSelect={toggleSelect}
            onFocus={(issue) => setFocusedKey(issueKey(issue))}
            onPick={onPick}
            onRename={onRename}
            renderMenu={renderMenu}
          />
          {unresolvedParents > 0 && (
            <div className='flex items-center justify-center gap-3 py-4 text-[13px] text-foreground-subtle'>
              <Button
                variant='secondary'
                size='sm'
                disabled={first.loading || second.loading || third.loading}
                onClick={() => setLoadParents(true)}
              >
                {first.loading || second.loading || third.loading
                  ? COPY.issues.tree.loadingParents
                  : COPY.issues.tree.loadParents(unresolvedParents)}
              </Button>
            </div>
          )}
        </>
      );
    }
    return (
      <IssueList
        groups={groups}
        flat={flat}
        collapsed={collapsed}
        scroller={scroller}
        focusedKey={effectiveFocus}
        selected={selected}
        editingKey={editingKey}
        me={list.me}
        progress={progress}
        onToggleGroup={toggleGroup}
        onCreateIn={(category) => openCreateIssue({ category, instanceId: focus || undefined })}
        onOpen={open}
        onSelect={toggleSelect}
        onFocus={(issue) => setFocusedKey(issueKey(issue))}
        onPick={onPick}
        onRename={onRename}
        renderMenu={renderMenu}
      />
    );
  })();

  return (
    <ParentsContext.Provider value={parentsOf}>
      <RequestsContext.Provider value={requestsApi}>
        <StatusDrag
          issues={[...fetchedParents, ...allIssues]}
          selected={selected}
          onReparent={reparent}
          renderOverlay={(moving) =>
            board ? <BoardOverlay moving={moving} /> : <ListOverlay moving={moving} />
          }
        >
          <section className='relative flex min-h-0 flex-1 flex-col motion-reduce:**:transition-none motion-reduce:**:animate-none'>
            <div className='px-6 pt-5'>
              <div className='flex items-center gap-3'>
                <h1 className='text-[22px] leading-7 font-semibold tracking-[-0.015em]'>
                  {copy.title}
                </h1>
                <span className='text-sm text-foreground-subtle tabular-nums'>
                  {list.pending
                    ? ''
                    : list.hasMore
                      ? copy.loaded(scoped.length, list.total)
                      : copy.count(visible.length, scoped.length)}
                </span>
                {fixtures && <span className='text-xs text-warning'>{copy.states.fixturesOn}</span>}
                <span className='flex-1' />
                <HostSwitch instances={list.instances} value={focus} onChange={setStoredFocus} />
                <ListSync
                  fetchedAt={list.fetchedAt}
                  refreshing={list.refreshing}
                  failed={list.refreshFailed.length > 0}
                  partial={
                    list.failures.length > 0 && list.answered > 0
                      ? hostTitle(list.failures[0].instance)
                      : null
                  }
                />
                <RefreshButton
                  refreshing={list.refreshing}
                  shortcut={label('issueRefresh')}
                  onRefresh={() => void list.refresh()}
                />
                <ViewsMenu
                  view={view}
                  saved={saved}
                  onApply={(next) => changeView(completeView(next))}
                  onSave={saveView}
                  onDelete={(id) => setSaved(saved.filter((item) => item.id !== id))}
                  onShowDeleted={() => setShowDeleted(true)}
                />
                <Button
                  onClick={() => openCreateIssue({ instanceId: focus || undefined })}
                  disabled={list.instances.length === 0}
                >
                  <FaPlus size={10} />
                  {copy.states.create}
                  <Kbd tone='inverse' className='ml-1'>
                    {label('issueCreate')}
                  </Kbd>
                </Button>
              </div>
              <div className='mt-4 flex flex-wrap items-center gap-2 pb-2.5'>
                <ScopeSwitch
                  value={view.scope}
                  onChange={(scope) => changeView({ ...view, scope })}
                />
                <FilterMenu
                  view={view}
                  issues={scoped}
                  open={filterOpen}
                  onOpenChange={setFilterOpen}
                  onChange={changeView}
                />
                <FilterChips view={view} issues={scoped} onChange={changeView} />
                <span className='flex-1' />
                <ClosedToggle
                  checked={view.showClosed}
                  onChange={(showClosed) => changeView({ ...view, showClosed })}
                />
                <Input
                  ref={searchRef}
                  type='search'
                  value={query}
                  aria-label={copy.search}
                  placeholder={`${copy.search}  ${label('issueSearch')}`}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      if (query) setQuery('');
                      else event.currentTarget.blur();
                    }
                    if (event.key === 'Enter' || event.key === 'ArrowDown')
                      event.currentTarget.blur();
                  }}
                  className='h-8 w-56 rounded-[10px] border-0 bg-[#1A1A19] text-[13px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_7%,transparent)] md:text-[13px]'
                />
                {!board && (
                  <GroupingMenu
                    value={grouping}
                    onChange={setGrouping}
                    onExpandAll={expandAll}
                    onCollapseAll={collapseAll}
                  />
                )}
                <DisplayMenu
                  unresolved={unresolvedCount(allIssues)}
                  loading={requests.loading}
                  onLoad={() => void requests.load(allIssues)}
                  onShowDeleted={() => setShowDeleted(true)}
                />
                <ViewSwitch value={layout} shortcut={label('issueView')} onChange={setLayout} />
              </div>
            </div>
            <div
              ref={setScroller}
              className={cn(
                '@container flex min-h-0 flex-1 flex-col px-4',
                // The board scrolls inside its columns. The list scrolls as a whole.
                board ? 'overflow-hidden pb-3' : 'overflow-y-auto pb-24'
              )}
            >
              {body}
              {list.hasMore && order.length > 0 && (
                <LoadMore
                  loaded={allIssues.length}
                  total={list.total}
                  loading={list.loadingMore}
                  onLoad={() => void list.loadMore()}
                />
              )}
            </div>
            <AnimatePresence>
              {peekIssue && (
                <IssuePeek
                  key={issueKey(peekIssue)}
                  issue={peekIssue}
                  onClose={() => setPeeking(false)}
                  onOpen={() => open(peekIssue)}
                  onDelete={() => {
                    setPeeking(false);
                    deletion.ask([peekIssue], allIssues);
                  }}
                />
              )}
            </AnimatePresence>
            <IssueSelectionBar
              issues={selectedIssues}
              onClear={() => setSelected(new Set())}
              onDelete={() => deletion.ask(selectedIssues, allIssues)}
            />
            {deletion.dialog}
            <RecentlyDeleted open={showDeleted} onOpenChange={setShowDeleted} />
            <AnchoredPicker
              request={picker}
              resolve={resolve}
              onClose={() => setPicker(null)}
              onParent={reparent}
            />
            <UndoBar request={undo} onDismiss={() => setUndo(null)} />
            <BoardMoveKeys
              enabled={idle && board}
              columns={onBoard}
              focused={focusedIssue}
              selected={selected}
              resolve={resolve}
            />
          </section>
        </StatusDrag>
      </RequestsContext.Provider>
    </ParentsContext.Provider>
  );
}
