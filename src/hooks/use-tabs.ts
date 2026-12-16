import { useCallback, useEffect, useMemo, useRef } from 'react';

import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';

import { useSetting } from '@/hooks/use-setting';
import { issueDetailQuery } from '@/lib/issues-queries/detail';
import { useIssueFixtures } from '@/lib/issues-queries/core';
import { read, write } from '@/lib/notify';
import { localReposQuery, mergeRequestQuery } from '@/lib/queries';
import {
  closeOthers,
  closeTab,
  closeToRight,
  moveTab,
  normaliseTabs,
  nthTab,
  openTab,
  parseTabPath,
  stepTab,
  togglePin,
  type Tab
} from '@/lib/tabs-model';

const START_PATH = '/inbox';

const readTabs = (queryClient: QueryClient) => normaliseTabs(read(queryClient, 'openTabs'));
const writeTabs = (queryClient: QueryClient, tabs: Tab[]) => write(queryClient, 'openTabs', tabs);

/** The open tabs, the one in view, and what can be done to them. */
export function useTabs() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [enabled] = useSetting('tabs');
  const [saved] = useSetting('openTabs');
  const tabs = useMemo(() => normaliseTabs(saved), [saved]);
  const pathname = useLocation({ select: (location) => location.pathname });
  const activeKey = useMemo(() => parseTabPath(pathname)?.key ?? null, [pathname]);

  const go = useCallback((path: string) => router.history.push(path), [router]);
  const activate = useCallback((tab: Tab) => go(tab.path), [go]);

  const close = useCallback(
    (key: string) => {
      const current = readTabs(queryClient);
      const result = closeTab(current, key);
      writeTabs(queryClient, result.tabs);
      // Only closing the tab in view moves the page.
      if (key === activeKey) go(result.next?.path ?? START_PATH);
    },
    [queryClient, activeKey, go]
  );
  const closeOther = useCallback(
    (key: string) => {
      writeTabs(queryClient, closeOthers(readTabs(queryClient), key));
      if (activeKey !== key)
        go(readTabs(queryClient).find((tab) => tab.key === key)?.path ?? START_PATH);
    },
    [queryClient, activeKey, go]
  );
  const closeRight = useCallback(
    (key: string) => {
      const next = closeToRight(readTabs(queryClient), key);
      writeTabs(queryClient, next);
      if (activeKey && !next.some((tab) => tab.key === activeKey)) {
        go(next.find((tab) => tab.key === key)?.path ?? START_PATH);
      }
    },
    [queryClient, activeKey, go]
  );
  const pin = useCallback(
    (key: string) => writeTabs(queryClient, togglePin(readTabs(queryClient), key)),
    [queryClient]
  );
  const move = useCallback(
    (from: string, to: string) => writeTabs(queryClient, moveTab(readTabs(queryClient), from, to)),
    [queryClient]
  );
  /** Open an address as a tab right after the one in view, and stay where you are. */
  const openInBackground = useCallback(
    (path: string, title?: string) => {
      const target = parseTabPath(path);
      if (!target) return;
      writeTabs(
        queryClient,
        openTab(
          readTabs(queryClient),
          { key: target.key, kind: target.kind, path, title },
          activeKey ?? undefined
        )
      );
    },
    [queryClient, activeKey]
  );
  const step = useCallback(
    (delta: number) => {
      const tab = stepTab(readTabs(queryClient), activeKey, delta);
      if (tab) go(tab.path);
    },
    [queryClient, activeKey, go]
  );
  const goTo = useCallback(
    (number: number) => {
      const tab = nthTab(readTabs(queryClient), number);
      if (tab) go(tab.path);
    },
    [queryClient, go]
  );
  return {
    enabled,
    tabs,
    activeKey,
    activate,
    close,
    closeOther,
    closeRight,
    pin,
    move,
    openInBackground,
    step,
    goTo
  };
}

/**
 * Keep the strip in step with the page. A request, issue or repository page gets a tab, and the
 * tab follows the page to its sub pages and takes the page title once it is known.
 */
export function useTabSync() {
  const queryClient = useQueryClient();
  const [enabled] = useSetting('tabs');
  const { pathname, searchStr } = useLocation({
    select: (location) => ({ pathname: location.pathname, searchStr: location.searchStr })
  });
  const target = useMemo(() => parseTabPath(pathname), [pathname]);
  const previous = useRef<string | undefined>(undefined);
  const fixtures = useIssueFixtures();
  const ids = target?.key.split(':') ?? [];
  const { data: request } = useQuery({
    ...mergeRequestQuery(Number(ids[1]), Number(ids[2]), Number(ids[3])),
    enabled: enabled && target?.kind === 'request'
  });
  const { data: issue } = useQuery({
    ...issueDetailQuery(fixtures, Number(ids[1]), Number(ids[2])),
    enabled: enabled && target?.kind === 'issue'
  });
  const { data: repos = [] } = useQuery({
    ...localReposQuery,
    enabled: enabled && target?.kind === 'repo'
  });
  const title =
    target?.kind === 'request'
      ? request?.row.title
      : target?.kind === 'issue'
        ? issue?.issue.title
        : target?.kind === 'repo'
          ? repos.find((repo) => String(repo.id) === ids[1])?.name
          : undefined;

  const key = target?.key;
  const kind = target?.kind;
  const path = pathname + searchStr;
  useEffect(() => {
    if (!enabled || !key || !kind) {
      previous.current = undefined;
      return;
    }
    const tabs = readTabs(queryClient);
    const next = openTab(tabs, { key, kind, path, title }, previous.current);
    if (next !== tabs) writeTabs(queryClient, next);
    previous.current = key;
  }, [enabled, key, kind, path, title, queryClient]);
}

/**
 * Open tabs from the mouse. A middle click on anything marked `data-tab-path` opens it in a tab
 * behind. A Ctrl or Cmd click does the same for the marked links, which are not selectable rows.
 */
export function useTabClicks() {
  const { enabled, openInBackground } = useTabs();
  useEffect(() => {
    if (!enabled) return;
    const find = (event: MouseEvent) =>
      event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tab-path]') : null;
    const onAux = (event: MouseEvent) => {
      const element = event.button === 1 ? find(event) : null;
      if (!element) return;
      event.preventDefault();
      openInBackground(element.dataset.tabPath ?? '', element.dataset.tabTitle);
    };
    const onClick = (event: MouseEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const element = find(event);
      if (!element || element.dataset.tabLink === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      openInBackground(element.dataset.tabPath ?? '', element.dataset.tabTitle);
    };
    // Capture, so a link does not navigate before the tab opens.
    document.addEventListener('auxclick', onAux, true);
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('auxclick', onAux, true);
      document.removeEventListener('click', onClick, true);
    };
  }, [enabled, openInBackground]);
}
