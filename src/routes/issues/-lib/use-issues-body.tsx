import { openUrl } from '@tauri-apps/plugin-opener';

import { RowMenu, type MenuEntry } from '@/components/global/row-menu';
import { Button } from '@/components/ui/button';
import { openCreateIssue } from '@/hooks/use-create-issue';
import { openHandover } from '@/hooks/use-handover';
import { openWorkFlow } from '@/hooks/use-work-flow';
import type { Issue } from '@/lib/bindings.gen';
import { hostOf } from '@/lib/hosts';
import { describeError } from '@/lib/ipc';
import { isUnsupported } from '@/lib/issues-queries/core';
import { issueKey } from '@/lib/keys';

import { COPY, WORK_COPY } from '@/constants';

import { FixturesButton } from '../-components/fixtures-button';
import { BoardSkeleton, IssueBoard } from '../-components/issue-board';
import { IssueList, IssueListSkeleton } from '../-components/issue-list';
import { type PickerKind } from '../-components/issue-picker';
import { rowId } from '../-components/issue-row';
import { EmptyState, ErrorState, NoHostState } from '../-components/issue-states';
import { IssueTree } from '../-components/issue-tree';
import { pinColumn } from './issues-board';
import type { IssuesLayoutState } from './use-issues-layout';
import type { IssuesSelectionState } from './use-issues-selection';
import type { IssuesState } from './use-issues-state';

export function useIssuesBody({
  copy,
  label,
  view,
  collapsed,
  pins,
  setPins,
  panelOpen,
  setPanelOpen,
  saved,
  setSaved,
  update,
  peeking,
  setLoadParents,
  setFocusedKey,
  editingKey,
  setEditingKey,
  scroller,
  allIssues,
  list,
  deletion,
  focus,
  scoped,
  visible,
  board,
  tree,
  flat,
  groups,
  first,
  second,
  third,
  unresolvedParents,
  treeRows,
  project,
  onBoard,
  offBoard,
  progress,
  byKey,
  selected,
  effectiveFocus,
  focusedIssue,
  clearFilters,
  filtered,
  open,
  toggleSelect,
  toggleGroup,
  toggleBranch,
  reparent,
  openPicker
}: {
  copy: IssuesState['copy'];
  label: IssuesState['label'];
  view: IssuesState['view'];
  collapsed: IssuesState['collapsed'];
  pins: IssuesState['pins'];
  setPins: IssuesState['setPins'];
  panelOpen: IssuesState['panelOpen'];
  setPanelOpen: IssuesState['setPanelOpen'];
  saved: IssuesState['saved'];
  setSaved: IssuesState['setSaved'];
  update: IssuesState['update'];
  peeking: IssuesState['peeking'];
  setLoadParents: IssuesState['setLoadParents'];
  setFocusedKey: IssuesState['setFocusedKey'];
  editingKey: IssuesState['editingKey'];
  setEditingKey: IssuesState['setEditingKey'];
  scroller: IssuesState['scroller'];
  allIssues: IssuesState['allIssues'];
  list: IssuesState['list'];
  deletion: IssuesState['deletion'];
  focus: IssuesState['focus'];
  scoped: IssuesState['scoped'];
  visible: IssuesState['visible'];
  board: IssuesLayoutState['board'];
  tree: IssuesLayoutState['tree'];
  flat: IssuesLayoutState['flat'];
  groups: IssuesLayoutState['groups'];
  first: IssuesLayoutState['first'];
  second: IssuesLayoutState['second'];
  third: IssuesLayoutState['third'];
  unresolvedParents: IssuesLayoutState['unresolvedParents'];
  treeRows: IssuesLayoutState['treeRows'];
  project: IssuesLayoutState['project'];
  onBoard: IssuesLayoutState['onBoard'];
  offBoard: IssuesLayoutState['offBoard'];
  progress: IssuesLayoutState['progress'];
  byKey: IssuesLayoutState['byKey'];
  selected: IssuesLayoutState['selected'];
  effectiveFocus: IssuesSelectionState['effectiveFocus'];
  focusedIssue: IssuesSelectionState['focusedIssue'];
  clearFilters: IssuesSelectionState['clearFilters'];
  filtered: IssuesSelectionState['filtered'];
  open: IssuesSelectionState['open'];
  toggleSelect: IssuesSelectionState['toggleSelect'];
  toggleGroup: IssuesSelectionState['toggleGroup'];
  toggleBranch: IssuesSelectionState['toggleBranch'];
  reparent: IssuesSelectionState['reparent'];
  openPicker: IssuesSelectionState['openPicker'];
}) {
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
      { label: copy.row.kind, shortcut: label('issueKind'), onSelect: pick('kind') },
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

  return { saveView, peekIssue, body };
}

export type IssuesBodyState = ReturnType<typeof useIssuesBody>;
