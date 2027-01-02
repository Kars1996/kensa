import { type ReactNode } from 'react';

import { useLocation } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import {
  FaCog,
  FaColumns,
  FaExternalLinkAlt,
  FaFolderOpen,
  FaInbox,
  FaPlay,
  FaSearch,
  FaSyncAlt,
  FaRegCircle,
  FaPlus,
  FaCodeBranch,
  FaMagic,
  FaRegCopy,
  FaRegStickyNote,
  FaTerminal,
  FaUndo,
  FaUserPlus
} from 'react-icons/fa';

import { FIND_EVENT } from '@/components/diff/use-diff-find';
import { type Entry, type EntryGroup } from '@/components/global/command-menu-rows';
import { toast } from '@/components/global/toaster';
import type { CommandMenuState } from '@/components/global/use-command-menu-state';
import { openAgentPrompt } from '@/hooks/use-agent-prompt';
import { openCreateIssue } from '@/hooks/use-create-issue';
import { openCreatePr } from '@/hooks/use-create-pr';
import { openHandover } from '@/hooks/use-handover';
import { openWorkFlow } from '@/hooks/use-work-flow';
import type { MergeRequestRow } from '@/lib/bindings.gen';
import { parsePrefix } from '@/lib/command-rank';
import { hostWords } from '@/lib/host-words';
import { hostOf, hostTitle, useSharedWords } from '@/lib/hosts';
import { requestKindChange } from '@/lib/issue-kind-request';
import { requestJudgeAll, requestJudgeLast } from '@/lib/judge-bus';
import { mrKeyOf } from '@/lib/keys';
import { fileNameOf } from '@/lib/paths';
import { requestRefresh } from '@/lib/refresh-request';
import { openRequestReview } from '@/lib/request-review';
import type { ShortcutId } from '@/lib/shortcuts';

import { CONFLICT_COPY, COPY, PR_COPY, WORK_COPY } from '@/constants';

import { Key } from './shortcut-sheet';

export function useCommandEntries({
  commandMenuOpen,
  toggleSidebar,
  toggleDevToolbar,
  addLocalRepo,
  navigate,
  label,
  setSheetOpen,
  setOpenPullOpen,
  query,
  choiceFor,
  scoped,
  changeQuery,
  instances,
  repos,
  inbox,
  refMark,
  issueHosts,
  cachedIssues,
  focus,
  setFocus,
  focusable,
  learning,
  params,
  onMergeRequest,
  lastCommit,
  onIssue,
  issueDetail,
  current,
  workOnRequest,
  cherryPick
}: {
  commandMenuOpen: CommandMenuState['commandMenuOpen'];
  toggleSidebar: CommandMenuState['toggleSidebar'];
  toggleDevToolbar: CommandMenuState['toggleDevToolbar'];
  addLocalRepo: CommandMenuState['addLocalRepo'];
  navigate: CommandMenuState['navigate'];
  label: CommandMenuState['label'];
  setSheetOpen: CommandMenuState['setSheetOpen'];
  setOpenPullOpen: CommandMenuState['setOpenPullOpen'];
  query: CommandMenuState['query'];
  choiceFor: CommandMenuState['choiceFor'];
  scoped: CommandMenuState['scoped'];
  changeQuery: CommandMenuState['changeQuery'];
  instances: CommandMenuState['instances'];
  repos: CommandMenuState['repos'];
  inbox: CommandMenuState['inbox'];
  refMark: CommandMenuState['refMark'];
  issueHosts: CommandMenuState['issueHosts'];
  cachedIssues: CommandMenuState['cachedIssues'];
  focus: CommandMenuState['focus'];
  setFocus: CommandMenuState['setFocus'];
  focusable: CommandMenuState['focusable'];
  learning: CommandMenuState['learning'];
  params: CommandMenuState['params'];
  onMergeRequest: CommandMenuState['onMergeRequest'];
  lastCommit: CommandMenuState['lastCommit'];
  onIssue: CommandMenuState['onIssue'];
  issueDetail: CommandMenuState['issueDetail'];
  current: CommandMenuState['current'];
  workOnRequest: CommandMenuState['workOnRequest'];
  cherryPick: CommandMenuState['cherryPick'];
}) {
  const { pathname } = useLocation();
  const copy = COPY.commandMenu.palette;
  const shared = useSharedWords();
  const { prefix, rest } = scoped || choiceFor ? { prefix: null, rest: query } : parsePrefix(query);
  const mode = prefix ?? 'all';
  // Fixed for as long as the menu is open, so the order does not shift under the cursor.

  /** Every item the menu can show, built only while it is open. */
  const entries: Entry[] = [];
  const peopleList: Array<{ name: string; count: number }> = [];
  if (commandMenuOpen && !scoped && !choiceFor) {
    const open = (path: string) => () => void navigate({ to: path });
    const goTo = (id: string, title: string, icon: ReactNode, path: string, shortcut: ShortcutId) =>
      entries.push({
        id: `go:${id}`,
        group: 'goTo',
        title,
        icon,
        shortcut: label(shortcut),
        onSelect: open(path)
      });
    goTo('inbox', COPY.sidebar.reviewRequests, <FaInbox />, '/inbox', 'goInbox');
    goTo('reviewing', COPY.sidebar.reviewing, <FaInbox />, '/reviewing', 'goReviewing');
    goTo('mine', COPY.sidebar.mine, <FaCodeBranch />, '/mine', 'goMine');
    goTo('mentions', COPY.sidebar.mentions, <FaInbox />, '/mentions', 'goMentions');
    goTo('flagged', COPY.sidebar.flagged, <FaInbox />, '/flagged', 'goFlagged');
    if (issueHosts.length > 0) {
      goTo('issues', COPY.issues.command.goTo, <FaRegCircle />, '/issues', 'goIssues');
    }
    goTo('settings', COPY.sidebar.settings, <FaCog />, '/settings', 'goSettings');

    const requestEntry = (row: MergeRequestRow, group: EntryGroup): Entry => ({
      id: `request:${mrKeyOf(row)}`,
      group,
      title: row.title,
      icon: <FaCodeBranch />,
      lead: refMark(row.instanceId, row.iid),
      trail: fileNameOf(row.projectPath, ''),
      words: [refMark(row.instanceId, row.iid), row.projectPath, row.author.name, row.sourceBranch],
      preview: copy.previewRequest(
        row.projectPath,
        row.author.name,
        row.sourceBranch,
        row.targetBranch
      ),
      onSelect: () =>
        void navigate({
          to: '/mr/$instance/$project/$iid',
          params: {
            instance: String(row.instanceId),
            project: String(row.projectId),
            iid: String(row.iid)
          }
        })
    });
    const searching = rest.trim() !== '';
    const people = new Map<string, number>();
    for (const row of inbox) people.set(row.author.name, (people.get(row.author.name) ?? 0) + 1);
    for (const [name, count] of people) peopleList.push({ name, count });
    const person = peopleList.find((item) =>
      rest.toLowerCase().startsWith(`${item.name.toLowerCase()} `)
    );
    for (const row of inbox.slice(0, searching ? 300 : 40))
      entries.push(requestEntry(row, 'requests'));
    for (const issue of cachedIssues.slice(0, searching ? 300 : 60)) {
      entries.push({
        id: `issue:${issue.instanceId}:${issue.id}`,
        group: 'issues',
        title: issue.title,
        icon: <FaRegCircle />,
        lead: issue.key,
        trail: issue.state,
        words: [issue.key, issue.project],
        preview: `${issue.project} · ${issue.state}`,
        onSelect: () =>
          void navigate({
            to: '/issues/$instance/$id',
            params: { instance: String(issue.instanceId), id: String(issue.id) }
          })
      });
    }
    for (const repo of repos) {
      entries.push({
        id: `repo:${repo.id}`,
        group: 'repos',
        title: repo.name,
        icon: <FaFolderOpen />,
        preview: repo.path,
        onSelect: () =>
          void navigate({ to: '/local/$repo/changes', params: { repo: String(repo.id) } })
      });
    }
    if (prefix === '@') {
      if (person) {
        for (const row of inbox.filter((item) => item.author.name === person.name)) {
          entries.push(requestEntry(row, 'personRequests'));
        }
      } else {
        for (const item of peopleList) {
          entries.push({
            id: `person:${item.name}`,
            group: 'people',
            title: item.name,
            icon: <FaUserPlus />,
            trail: copy.requestCount(item.count),
            keepOpen: true,
            onSelect: () => changeQuery(`@${item.name} `)
          });
        }
      }
    }
    if (prefix === '?') {
      for (const item of copy.prefixes) {
        entries.push({
          id: `help:${item.key}`,
          group: 'help',
          title: hostWords(item.label, shared),
          icon: <Key>{item.key}</Key>,
          keepOpen: true,
          onSelect: () => changeQuery(item.key === '/' ? '/' : `${item.key} `)
        });
      }
      entries.push({
        id: 'help:shortcuts',
        group: 'help',
        title: COPY.commandMenu.shortcutSheet,
        icon: <FaTerminal />,
        shortcut: label('shortcutSheet'),
        onSelect: () => setSheetOpen(true)
      });
    }
    const act = (
      id: string,
      title: string,
      icon: ReactNode,
      onSelect: () => void,
      shortcut?: string,
      group: EntryGroup = 'actions'
    ) => entries.push({ id: `action:${id}`, group, title, icon, shortcut, onSelect });
    if (onMergeRequest && current) {
      const host = hostOf(instances.find((item) => item.id === current.row.instanceId));
      const here = (
        id: string,
        title: string,
        icon: ReactNode,
        onSelect: () => void,
        key?: string
      ) => act(`this:${id}`, title, icon, onSelect, key, 'this');
      here(
        'pipeline',
        hostWords(COPY.commandMenu.openPipeline, host),
        <FaPlay />,
        () =>
          void navigate({
            to: '/mr/$instance/$project/$iid/pipeline',
            params: { instance: params.instance!, project: params.project!, iid: params.iid! }
          })
      );
      here('work', WORK_COPY.workOn, <FaCodeBranch />, workOnRequest, label('checkOut'));
      here('handover', WORK_COPY.handover, <FaRegStickyNote />, () =>
        openHandover({
          kind: 'request',
          instanceId: current.row.instanceId,
          projectId: current.row.projectId,
          iid: current.row.iid
        })
      );
      here('agent-prompt', WORK_COPY.agentPrompt.action, <FaRegCopy />, () =>
        openAgentPrompt({
          instanceId: current.row.instanceId,
          projectId: current.row.projectId,
          iid: current.row.iid
        })
      );
      here('judge-all', WORK_COPY.judge.batch.all, <FaMagic />, () => requestJudgeAll());
      here('judge-last', WORK_COPY.judge.command, <FaMagic />, () => {
        if (!requestJudgeLast()) toast(WORK_COPY.judge.commandNone);
      });
      if (current.row.hasConflicts && current.state === 'opened') {
        here(
          'conflicts',
          CONFLICT_COPY.menu,
          <FaCodeBranch />,
          () =>
            void navigate({
              to: '/mr/$instance/$project/$iid/conflicts',
              params: { instance: params.instance!, project: params.project!, iid: params.iid! }
            })
        );
      }
      if (lastCommit) {
        here(
          'cherry',
          COPY.commandMenu.cherryPick(lastCommit.shortSha),
          <FaRegCopy />,
          () => void cherryPick()
        );
      }
      here(
        'refresh',
        COPY.mr.refresh.action,
        <FaSyncAlt />,
        requestRefresh,
        label('refreshRequest')
      );
      if (current.state === 'opened') {
        here(
          'review',
          COPY.mr.people.requestReviewFrom,
          <FaUserPlus />,
          openRequestReview,
          label('requestReview')
        );
      }
      here(
        'web',
        COPY.commandMenu.openWeb(refMark(current.row.instanceId, current.row.iid)),
        <FaExternalLinkAlt />,
        () => void openUrl(current.row.webUrl),
        label('openWeb')
      );
    }
    if (onIssue && issueDetail) {
      const issue = issueDetail.issue;
      act(
        'issue:work',
        WORK_COPY.workOn,
        <FaCodeBranch />,
        () =>
          openWorkFlow({
            kind: 'issue',
            instanceId: issue.instanceId,
            id: issue.id,
            key: issue.key,
            title: issue.title,
            issueKind: issue.kind,
            project: issue.project
          }),
        undefined,
        'this'
      );
      act(
        'issue:handover',
        WORK_COPY.handover,
        <FaRegStickyNote />,
        () => openHandover({ kind: 'issue', instanceId: issue.instanceId, id: issue.id }),
        undefined,
        'this'
      );
    }
    if (focusable.length > 1) {
      if (focus !== 0)
        act('focus:all', COPY.focus.all, <FaPlay />, () => setFocus(0), undefined, 'focus');
      for (const instance of focusable.filter((item) => item.id !== focus)) {
        act(
          `focus:${instance.id}`,
          COPY.focus.focusOn(hostTitle(instance)),
          <FaPlay />,
          () => setFocus(instance.id),
          undefined,
          'focus'
        );
      }
    }
    if (issueHosts.length > 0) {
      act(
        'issue-create',
        COPY.issues.command.create,
        <FaPlus />,
        () => openCreateIssue(),
        label('issueCreate')
      );
      if (pathname === '/issues') {
        act(
          'issue-kind',
          COPY.issues.command.changeKind,
          <FaRegCircle />,
          () => setTimeout(requestKindChange, 50),
          label('issueKind')
        );
      }
    }
    if (params.repo && !Number.isNaN(Number(params.repo))) {
      act(
        'create-pr',
        PR_COPY.command,
        <FaCodeBranch />,
        () => openCreatePr({ repoId: Number(params.repo) }),
        label('createPullRequest')
      );
    }
    if (params.repo && !Number.isNaN(Number(params.repo))) {
      act(
        'repo-branches',
        COPY.localRepo.branches.command,
        <FaCodeBranch />,
        () => void navigate({ to: '/local/$repo/branches', params: { repo: String(params.repo) } })
      );
    }
    if (instances.some((instance) => instance.kind === 'azure')) {
      act('open-pull', COPY.commandMenu.openPull.action, <FaCodeBranch />, () =>
        setOpenPullOpen(true)
      );
    }
    act('add-repo', COPY.localRepo.addEllipsis, <FaPlus />, addLocalRepo);
    if (onMergeRequest || params.repo) {
      act(
        'find-in-diff',
        COPY.diffFind.command,
        <FaSearch />,
        // Wait for the menu to close, so the bar can take the focus.
        () => setTimeout(() => window.dispatchEvent(new Event(FIND_EVENT)), 50),
        label('findInDiff')
      );
    }
    act(
      'sidebar',
      COPY.commandMenu.toggleSidebar,
      <FaColumns />,
      toggleSidebar,
      label('toggleSidebar')
    );
    act(
      'settings-search',
      COPY.commandMenu.shortcutNames.settingsSearch,
      <FaCog />,
      () => changeQuery('/'),
      label('settingsSearch')
    );
    if (import.meta.env.DEV) {
      act(
        'dev-toolbar',
        COPY.commandMenu.toggleDevToolbar,
        <FaTerminal />,
        toggleDevToolbar,
        label('devToolbar')
      );
    }
    if (learning.enabled && Object.keys(learning.learned).length > 0) {
      act('reset-learning', copy.reset, <FaUndo />, () => {
        learning.reset();
        toast(copy.resetDone);
      });
    }
  }

  return { copy, prefix, rest, mode, entries, peopleList };
}
