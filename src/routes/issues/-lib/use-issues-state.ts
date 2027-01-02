import { useEffect, useMemo, useRef, useState } from 'react';

import { useNavigate } from '@tanstack/react-router';

import { useCreateIssueState } from '@/hooks/use-create-issue';
import { useDebounced } from '@/hooks/use-debounced';
import { useSetting } from '@/hooks/use-setting';
import { CLOSED_CATEGORIES, matchesQuery, matchesView } from '@/lib/issues-model';
import { useIssueFixtures } from '@/lib/issues-queries/core';
import { useIssueList } from '@/lib/issues-queries/list';
import { useIssueActions } from '@/lib/issues-queries/mutations';
import { useIssueRequests } from '@/lib/issues-queries/requests';
import { useShortcuts } from '@/lib/shortcuts';

import { COPY } from '@/constants';

import { useDeleteFlow } from '../-components/issue-delete';
import { listMemory } from '../-components/issue-list';
import { type PickerRequest } from '../-components/issue-picker';
import { type UndoRequest } from '../-components/undo-bar';
import { completeView } from './issues-filter';

/** The "open as" settings apply once each time Kensa starts. After that the last choice stays. */
export let startupApplied = false;

export function useIssuesState() {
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
  const [showQueries, setShowQueries] = useState(false);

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
  const anchorKeyRef = useRef<string | null>(null);
  const undoCountRef = useRef(0);

  // A saved query decides itself which states it shows.
  const showClosed = view.showClosed || view.savedQuery !== null;
  const rawList = useIssueList(view.scope, showClosed, 0, { view, query: hostQuery });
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
          (showClosed || !CLOSED_CATEGORIES.includes(issue.category))
      ),
    [allIssues, focus, showClosed]
  );
  const visible = useMemo(
    () => scoped.filter((issue) => matchesView(issue, view) && matchesQuery(issue, query)),
    [scoped, view, query]
  );

  return {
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
  };
}

export type IssuesState = ReturnType<typeof useIssuesState>;
