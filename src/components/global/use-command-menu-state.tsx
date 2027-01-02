import { useEffect, useRef, useState } from 'react';

import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import { useHotkeys } from 'react-hotkeys-hook';

import { useCommandLearning } from '@/hooks/use-command-learning';
import { useFocus, useInboxRows } from '@/hooks/use-focus';
import { useRefMark } from '@/hooks/use-ref-mark';
import { useSetting } from '@/hooks/use-setting';
import { openWorkFlow } from '@/hooks/use-work-flow';
import type { Issue, MergeRequestRow } from '@/lib/bindings.gen';
import { clock } from '@/lib/command-rank';
import { hostOf } from '@/lib/hosts';
import { commands, describeError } from '@/lib/ipc';
import { asArray, issuesFrom } from '@/lib/issue-cache';
import { useIssueFixtures, useIssueInstances } from '@/lib/issues-queries/core';
import { issueDetailQuery } from '@/lib/issues-queries/detail';
import { parseScope, stepBack, type PaletteScope } from '@/lib/palette-scope';
import {
  instancesQuery,
  localReposQuery,
  mergeRequestCommitsQuery,
  mergeRequestQuery
} from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import type { SettingEntry } from '@/lib/settings-registry';
import { useShellActions } from '@/lib/shell-context';
import { useShell } from '@/lib/shell-context';
import { useShortcuts } from '@/lib/shortcuts';

import { COPY } from '@/constants';

import { useGoShortcuts } from './use-go-shortcuts';

/** Every issue any list has loaded, once each, the newest change first. */
export function readCachedIssues(client: QueryClient): Issue[] {
  const seen = new Map<string, Issue>();
  for (const [, cached] of client.getQueriesData<unknown>({
    queryKey: [...queryKeys.issues, 'list']
  })) {
    for (const issue of issuesFrom(cached)) seen.set(`${issue.instanceId}:${issue.id}`, issue);
  }
  return [...seen.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function useCommandMenuState() {
  const {
    commandMenuOpen,
    setCommandMenuOpen,
    commandMenuScope,
    toggleSidebar,
    toggleDevToolbar,
    addLocalRepo
  } = useShell();
  const navigate = useNavigate();
  const { showError } = useShellActions();
  const { keys, label } = useShortcuts();
  const queryClient = useQueryClient();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [openPullOpen, setOpenPullOpen] = useState(false);
  const [query, setQuery] = useState('');
  // The item the cursor is on. It is kept here so Tab can jump to the next group.
  const [selected, setSelected] = useState('');
  // The time that learned scores fade from. It stays fixed while the menu is open.
  const [now, setNow] = useState(clock);
  const listRef = useRef<HTMLDivElement>(null);
  // A choice setting, such as the theme, shows its options in place of the normal list.
  const [choiceFor, setChoiceFor] = useState<SettingEntry | null>(null);
  // The scope narrows the menu to settings. A key opens it there, or a typed prefix puts it there.
  // `override` is set once the person types a prefix or leaves the scope, and beats the key's scope.
  const [override, setOverride] = useState<PaletteScope | null>(null);
  const scope = override ?? commandMenuScope;
  const scopeOrigin = override === 'settings' ? 'typed' : 'opened';
  const scoped = scope === 'settings';
  const changeQuery = (text: string) => {
    if (!scoped && !choiceFor) {
      const parsed = parseScope(text);
      if (parsed.scoped) {
        setOverride('settings');
        setQuery(parsed.rest);
        return;
      }
    }
    setQuery(text);
  };
  // Escape goes back one level at a time: the options of a setting, then the scope, then closed.
  const stepBackOrClose = (): boolean => {
    const step = stepBack({ choiceOpen: choiceFor !== null, scope, scopeOrigin });
    if (step === 'leave-choice') setChoiceFor(null);
    else if (step === 'leave-scope') setOverride('all');
    else return false;
    setQuery('');
    return true;
  };
  const [status, setStatus] = useState('');
  const statusTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const announce = (text: string) => {
    setStatus(text);
    clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => setStatus(''), 2600);
  };
  useEffect(() => () => clearTimeout(statusTimer.current), []);
  useHotkeys(keys('shortcutSheet'), () => setSheetOpen(true), { preventDefault: true });
  const { data: instances = [] } = useQuery(instancesQuery);
  const { data: repos = [] } = useQuery(localReposQuery);
  const { data: inboxData, isLoading: inboxLoading } = useInboxRows();
  const inbox = asArray<MergeRequestRow>(inboxData);
  const refMark = useRefMark();
  const { instances: issueHosts } = useIssueInstances();
  // Issues come from the lists the page already loaded, so opening the menu asks no host anything.
  const cachedIssues =
    commandMenuOpen && issueHosts.length > 0 ? readCachedIssues(queryClient) : [];
  const { focus, setFocus, instances: focusable } = useFocus();
  const learning = useCommandLearning();
  // Read through `useSetting`, so a change in Settings reaches the open menu at once.
  const [priority, setPriority] = useSetting('commandPriority');
  // On a merge request page the menu offers what can be done to that request.
  const params = useParams({ strict: false }) as {
    instance?: string;
    project?: string;
    iid?: string;
    repo?: string;
    id?: string;
  };
  const onMergeRequest = params.instance && params.project && params.iid;
  const { data: commits = [] } = useQuery({
    ...mergeRequestCommitsQuery(
      Number(params.instance),
      Number(params.project),
      Number(params.iid)
    ),
    enabled: Boolean(onMergeRequest)
  });
  const lastCommit = commits.at(-1);
  const onIssue = Boolean(params.id && params.instance && !params.iid);
  const issueFixtures = useIssueFixtures();
  const { data: issueDetail } = useQuery({
    ...issueDetailQuery(issueFixtures, Number(params.instance), Number(params.id)),
    enabled: onIssue
  });
  const { data: current } = useQuery({
    ...mergeRequestQuery(Number(params.instance), Number(params.project), Number(params.iid)),
    enabled: Boolean(onMergeRequest)
  });

  /** Go to the clone and the source branch of the open merge request. */
  const workOnRequest = () => {
    if (!current) return;
    openWorkFlow({
      kind: 'request',
      instanceId: current.row.instanceId,
      projectId: current.row.projectId,
      iid: current.row.iid,
      projectPath: current.row.projectPath,
      sourceBranch: current.row.sourceBranch,
      title: current.row.title
    });
  };
  /** Apply the newest commit of the merge request to whatever the user has checked out. */
  const cherryPick = async () => {
    if (!current || !lastCommit) return;
    const instance = instances.find((item) => item.id === current.row.instanceId);
    const host = instance ? new URL(instance.baseUrl).host : '';
    try {
      const repo = await commands.matchLocalRepo(host, current.row.projectPath);
      if (!repo) {
        showError(COPY.commandMenu.cherryPick(lastCommit.shortSha), COPY.commandMenu.noClone);
        return;
      }
      await commands.fetchRemote(repo.id);
      await commands.cherryPickCommit(repo.id, lastCommit.sha);
    } catch (error) {
      showError(COPY.commandMenu.cherryFailed, describeError(error));
    }
  };
  useHotkeys(keys('openWeb'), () => current && void openUrl(current.row.webUrl), {
    preventDefault: true,
    enabled: Boolean(current)
  });
  useHotkeys(keys('checkOut'), workOnRequest, {
    enabled: Boolean(current && current.state === 'opened')
  });
  useGoShortcuts({
    params,
    request: current,
    host: hostOf(instances.find((item) => item.id === current?.row.instanceId)),
    issue: issueDetail,
    hasIssues: issueHosts.length > 0
  });

  // Close the menu and forget what was typed, so the next time it opens clean.
  const closeMenu = () => {
    // The clock moves on each time the menu closes. A time that old changes no score visibly.
    setNow(clock());
    setCommandMenuOpen(false);
    setQuery('');
    setSelected('');
    setChoiceFor(null);
    setOverride(null);
  };
  // Close first so the menu is gone before the action runs.
  const run = (action: () => void) => () => {
    closeMenu();
    action();
  };

  return {
    commandMenuOpen,
    setCommandMenuOpen,
    toggleSidebar,
    toggleDevToolbar,
    addLocalRepo,
    navigate,
    keys,
    label,
    sheetOpen,
    setSheetOpen,
    openPullOpen,
    setOpenPullOpen,
    query,
    setQuery,
    selected,
    setSelected,
    now,
    listRef,
    choiceFor,
    setChoiceFor,
    setOverride,
    scope,
    scopeOrigin,
    scoped,
    changeQuery,
    stepBackOrClose,
    status,
    announce,
    instances,
    repos,
    inboxLoading,
    inbox,
    refMark,
    issueHosts,
    cachedIssues,
    focus,
    setFocus,
    focusable,
    learning,
    priority,
    setPriority,
    params,
    onMergeRequest,
    lastCommit,
    onIssue,
    issueDetail,
    current,
    workOnRequest,
    cherryPick,
    closeMenu,
    run
  };
}

export type CommandMenuState = ReturnType<typeof useCommandMenuState>;
