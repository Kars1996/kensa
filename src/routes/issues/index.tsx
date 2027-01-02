import { createFileRoute } from '@tanstack/react-router';
import { AnimatePresence } from 'motion/react';
import { FaPlus } from 'react-icons/fa';

import { Kbd } from '@/components/global/kbd';
import { Segmented } from '@/components/global/segmented';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { openCreateIssue } from '@/hooks/use-create-issue';
import { hostTitle } from '@/lib/hosts';
import { unresolvedCount } from '@/lib/issues-requests';
import { issueKey } from '@/lib/keys';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { BoardOverlay } from './-components/board-card';
import { BoardMoveKeys } from './-components/issue-board';
import { RecentlyDeleted } from './-components/issue-delete';
import { FilterChips, FilterMenu } from './-components/issue-filter-menu';
import {
  ClosedToggle,
  DisplayMenu,
  GroupingMenu,
  ScopeSwitch,
  ViewsMenu,
  ViewSwitch
} from './-components/issue-filters';
import { ListOverlay } from './-components/issue-list';
import { ListSync, LoadMore, RefreshButton } from './-components/issue-list-status';
import { ParentsContext } from './-components/issue-parents';
import { IssuePeek } from './-components/issue-peek';
import { AnchoredPicker } from './-components/issue-picker';
import { RequestsContext } from './-components/request-chip';
import { QueryChip, SavedQueriesDialog } from './-components/saved-queries';
import { IssueSelectionBar } from './-components/selection-bar';
import { StatusDrag } from './-components/status-drag';
import { UndoBar } from './-components/undo-bar';
import { completeView } from './-lib/issues-filter';
import { useIssuesBody } from './-lib/use-issues-body';
import { useIssuesKeys } from './-lib/use-issues-keys';
import { useIssuesLayout } from './-lib/use-issues-layout';
import { useIssuesSelection } from './-lib/use-issues-selection';
import { useIssuesState } from './-lib/use-issues-state';

export const Route = createFileRoute('/issues/')({ component: IssuesPage });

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
  const {
    copy,
    navigate,
    keys,
    label,
    fixtures,
    setView,
    view,
    collapsed,
    setCollapsed,
    layout,
    setLayout,
    grouping,
    setGrouping,
    treeCollapsed,
    setTreeCollapsed,
    pins,
    setPins,
    panelOpen,
    setPanelOpen,
    saved,
    setSaved,
    setStoredFocus,
    update,
    creating,
    showDeleted,
    setShowDeleted,
    showQueries,
    setShowQueries,
    query,
    setQuery,
    peeking,
    setPeeking,
    filterOpen,
    setFilterOpen,
    loadParents,
    setLoadParents,
    undo,
    setUndo,
    focusedKey,
    setFocusedKey,
    picked,
    setSelected,
    editingKey,
    setEditingKey,
    picker,
    setPicker,
    scroller,
    setScroller,
    searchRef,
    anchorKeyRef,
    undoCountRef,
    requests,
    allIssues,
    list,
    requestsApi,
    deletion,
    focus,
    scoped,
    visible
  } = useIssuesState();
  const {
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
  } = useIssuesLayout({
    collapsed,
    layout,
    grouping,
    treeCollapsed,
    pins,
    loadParents,
    picked,
    allIssues,
    visible
  });
  const {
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
  } = useIssuesSelection({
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
  });

  const { idle } = useIssuesKeys({
    keys,
    setLayout,
    creating,
    dialogOpen: showDeleted || showQueries,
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
  });

  const { saveView, peekIssue, body } = useIssuesBody({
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
  });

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
                  onShowQueries={() => setShowQueries(true)}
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
                {view.savedQuery ? (
                  <QueryChip
                    name={view.savedQuery.name}
                    onClear={() => changeView({ ...view, savedQuery: null })}
                  />
                ) : (
                  <ScopeSwitch
                    value={view.scope}
                    onChange={(scope) => changeView({ ...view, scope })}
                  />
                )}
                <FilterMenu
                  view={view}
                  issues={scoped}
                  open={filterOpen}
                  onOpenChange={setFilterOpen}
                  onChange={changeView}
                />
                <FilterChips view={view} issues={scoped} onChange={changeView} />
                <span className='flex-1' />
                {!view.savedQuery && (
                  <ClosedToggle
                    checked={view.showClosed}
                    onChange={(showClosed) => changeView({ ...view, showClosed })}
                  />
                )}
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
            <SavedQueriesDialog
              open={showQueries}
              onOpenChange={setShowQueries}
              instanceIds={list.instances
                .filter((instance) => focus === 0 || instance.id === focus)
                .map((instance) => instance.id)}
              project={view.projects.length === 1 ? view.projects[0] : null}
              onChoose={(savedQuery) => changeView({ ...view, savedQuery })}
            />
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
