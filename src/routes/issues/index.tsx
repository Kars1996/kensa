import { useEffect, useMemo, useRef, useState } from 'react';

import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import { AnimatePresence } from 'motion/react';
import { useHotkeys } from 'react-hotkeys-hook';
import { FaPlus } from 'react-icons/fa';

import { RowMenu, type MenuEntry } from '@/components/global/row-menu';
import { Segmented } from '@/components/global/segmented';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { openCreateIssue, useCreateIssueState } from '@/hooks/use-create-issue';
import { useDebounced } from '@/hooks/use-debounced';
import { useSetting } from '@/hooks/use-setting';
import type { Issue, StatusCategory } from '@/lib/bindings.gen';
import { hostOf, hostTitle } from '@/lib/hosts';
import { describeError } from '@/lib/ipc';
import {
  childProgress,
  CLOSED_CATEGORIES,
  groupIssues,
  issueKey,
  matchesQuery,
  matchesView,
  viewIsFiltered
} from '@/lib/issues-model';
import {
  isUnsupported,
  useIssueActions,
  useIssueFixtures,
  useIssueList
} from '@/lib/issues-queries';
import { useShortcuts } from '@/lib/shortcuts';

import { COPY } from '@/constants';
import { DEFAULT_ISSUES_VIEW, type IssuesView } from '@/constants/settings';

import { FixturesButton } from './-components/fixtures-button';
import {
  ClosedToggle,
  IssueFilters,
  ScopeSwitch,
  ViewsMenu,
  ViewSwitch
} from './-components/issue-filters';
import { flatten, IssueList, IssueListSkeleton, listMemory } from './-components/issue-list';
import { ListStatus, LoadMore, RefreshButton } from './-components/issue-list-status';
import { IssuePeek } from './-components/issue-peek';
import { AnchoredPicker, type PickerKind, type PickerRequest } from './-components/issue-picker';
import { rowId } from './-components/issue-row';
import { EmptyState, ErrorState, NoHostState } from './-components/issue-states';
import { SelectionBar } from './-components/selection-bar';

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
  const copy = COPY.issues;
  const navigate = useNavigate();
  const { keys, label } = useShortcuts();
  const fixtures = useIssueFixtures();
  const [view, setView] = useSetting('issuesView');
  const [collapsed, setCollapsed] = useSetting('issuesCollapsed');
  const [saved, setSaved] = useSetting('issuesSavedViews');
  const [storedFocus, setStoredFocus] = useSetting('focusInstance');
  const { update } = useIssueActions();
  const { open: creating } = useCreateIssueState();

  const [query, setQuery] = useState('');
  // The loaded rows are filtered at once. A long list also asks the host once typing pauses.
  const hostQuery = useDebounced(query, 350);
  const [peeking, setPeeking] = useState(false);
  const [focusedKey, setFocusedKey] = useState<string | null>(listMemory.focusedKey);
  const [picked, setSelected] = useState<Set<string>>(() => new Set(listMemory.selected));
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [picker, setPicker] = useState<PickerRequest | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const anchorKey = useRef<string | null>(null);

  const list = useIssueList(view.scope, view.showClosed, 0, { view, query: hostQuery });
  const focus = list.instances.some((instance) => instance.id === storedFocus) ? storedFocus : 0;
  const scoped = useMemo(
    () =>
      list.issues.filter(
        (issue) =>
          (focus === 0 || issue.instanceId === focus) &&
          (view.showClosed || !CLOSED_CATEGORIES.includes(issue.category))
      ),
    [list.issues, focus, view.showClosed]
  );
  const visible = useMemo(
    () => scoped.filter((issue) => matchesView(issue, view) && matchesQuery(issue, query)),
    [scoped, view, query]
  );
  const groups = useMemo(() => groupIssues(visible), [visible]);
  const items = useMemo(() => flatten(groups, collapsed), [groups, collapsed]);
  const progress = useMemo(() => childProgress(list.issues), [list.issues]);
  const order = useMemo(
    () => items.flatMap((item) => (item.type === 'issue' ? [item.issue] : [])),
    [items]
  );
  const byKey = useMemo(
    () => new Map(list.issues.map((issue) => [issueKey(issue), issue])),
    [list.issues]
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
  const toggleSelect = (issue: Issue, range: boolean) => {
    const key = issueKey(issue);
    setSelected((current) => {
      const next = new Set(current);
      if (range && anchorKey.current) {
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

  const idle = picker === null && editingKey === null && !creating;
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
    () => focusedIssue && toggleSelect(focusedIssue, false),
    whenIdle
  );
  useHotkeys(
    keys('issueCreate'),
    () => openCreateIssue({ instanceId: focus || undefined }),
    whenIdle
  );
  useHotkeys(keys('issueStatus'), () => pickFromKey('status'), whenIdle);
  useHotkeys(keys('issueAssign'), () => pickFromKey('assignee'), whenIdle);
  useHotkeys(keys('issuePriority'), () => pickFromKey('priority'), whenIdle);
  useHotkeys(keys('issueLabels'), () => pickFromKey('labels'), whenIdle);
  useHotkeys(
    keys('issueEdit'),
    () => focusedIssue && setEditingKey(issueKey(focusedIssue)),
    whenIdle
  );
  useHotkeys(keys('issueSearch'), () => searchRef.current?.focus(), whenIdle);
  useHotkeys(keys('issueRefresh'), () => void list.refresh(), whenIdle);
  useHotkeys(
    keys('issuePeek'),
    () => setPeeking((open) => !open && focusedIssue !== null),
    whenIdle
  );
  // Escape closes the preview first, and only then clears a selection.
  useHotkeys('esc', () => setPeeking(false), { enabled: idle && peeking });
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
      'separator',
      { label: copy.row.status, shortcut: label('issueStatus'), onSelect: pick('status') },
      { label: copy.row.assignee, shortcut: label('issueAssign'), onSelect: pick('assignee') },
      { label: copy.row.priority, shortcut: label('issuePriority'), onSelect: pick('priority') },
      { label: copy.row.labels, shortcut: label('issueLabels'), onSelect: pick('labels') },
      { label: copy.row.edit, shortcut: label('issueEdit'), onSelect: () => setEditingKey(key) },
      {
        label: selected.has(key) ? copy.row.unselect : copy.row.select,
        shortcut: label('issueSelect'),
        onSelect: () => toggleSelect(issue, false)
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
    if (!list.loaded || (list.pending && !allFailed)) return <IssueListSkeleton />;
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
    if (order.length === 0 && items.length === 0) {
      return (
        <EmptyState
          filtered={filtered || scoped.length > 0}
          scope={view.scope}
          onClear={clearFilters}
          onCreate={() => openCreateIssue({ instanceId: focus || undefined })}
        />
      );
    }
    return (
      <IssueList
        groups={groups}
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
        onPick={(issue, kind, anchor) => {
          const key = issueKey(issue);
          openPicker(kind, selected.has(key) ? [...selected] : [key], anchor);
        }}
        onRename={(issue, title) => {
          setEditingKey(null);
          if (title) update.mutate({ issue, patch: { title }, change: { title } });
        }}
        renderMenu={(issue, children) => (
          <RowMenu className='block' items={() => menuItems(issue)}>
            {children}
          </RowMenu>
        )}
      />
    );
  })();

  return (
    <section className='relative flex min-h-0 flex-1 flex-col motion-reduce:**:transition-none motion-reduce:**:animate-none'>
      <div className='px-6 pt-5'>
        <div className='flex items-center gap-3'>
          <h1 className='text-[22px] leading-7 font-semibold tracking-[-0.015em]'>{copy.title}</h1>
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
          <RefreshButton
            refreshing={list.refreshing}
            shortcut={label('issueRefresh')}
            onRefresh={() => void list.refresh()}
          />
          <ViewsMenu
            view={view}
            saved={saved}
            onApply={changeView}
            onSave={saveView}
            onDelete={(id) => setSaved(saved.filter((item) => item.id !== id))}
          />
          <Button
            onClick={() => openCreateIssue({ instanceId: focus || undefined })}
            disabled={list.instances.length === 0}
          >
            <FaPlus size={10} />
            {copy.states.create}
            <kbd className='ml-1 rounded bg-black/15 px-1 font-sans text-[11px]'>
              {label('issueCreate')}
            </kbd>
          </Button>
        </div>
        <div className='mt-4 flex flex-wrap items-center gap-2 pb-2.5'>
          <ScopeSwitch value={view.scope} onChange={(scope) => changeView({ ...view, scope })} />
          <IssueFilters view={view} issues={scoped} onChange={changeView} />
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
              if (event.key === 'Enter' || event.key === 'ArrowDown') event.currentTarget.blur();
            }}
            className='h-8 w-56 rounded-[10px] border-0 bg-[#1A1A19] text-[13px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_7%,transparent)] md:text-[13px]'
          />
          <ViewSwitch />
        </div>
      </div>
      <ListStatus
        fetchedAt={list.fetchedAt}
        refreshing={list.refreshing}
        failed={list.refreshFailed.length > 0}
      />
      {list.failures.length > 0 && list.answered > 0 && (
        <p role='status' className='px-6 pb-2 text-xs text-warning'>
          {copy.states.cachedFailed(hostTitle(list.failures[0].instance))}
        </p>
      )}
      <div
        ref={setScroller}
        className='@container flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-24'
      >
        {body}
        {list.hasMore && order.length > 0 && (
          <LoadMore
            loaded={list.issues.length}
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
          />
        )}
      </AnimatePresence>
      <SelectionBar issues={selectedIssues} onClear={() => setSelected(new Set())} />
      <AnchoredPicker request={picker} resolve={resolve} onClose={() => setPicker(null)} />
    </section>
  );
}
