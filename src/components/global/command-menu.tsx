import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';

import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import { useHotkeys } from 'react-hotkeys-hook';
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
import {
  EntryRow,
  SHOWN,
  type Entry,
  type EntryGroup
} from '@/components/global/command-menu-rows';
import { CommandSettings } from '@/components/global/command-menu-settings';
import { toast } from '@/components/global/toaster';
import { PersonalCommands } from '@/components/personal/command-items';
import { Button } from '@/components/ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { openAgentPrompt } from '@/hooks/use-agent-prompt';
import { useCommandLearning } from '@/hooks/use-command-learning';
import { openCreateIssue } from '@/hooks/use-create-issue';
import { openCreatePr } from '@/hooks/use-create-pr';
import { useFocus, useInboxRows } from '@/hooks/use-focus';
import { openHandover } from '@/hooks/use-handover';
import { useRefMark } from '@/hooks/use-ref-mark';
import { useSetting } from '@/hooks/use-setting';
import { openWorkFlow } from '@/hooks/use-work-flow';
import { fileNameOf } from '@/lib/paths';
import { mrKeyOf } from '@/lib/keys';
import type { Issue, MergeRequestRow } from '@/lib/bindings.gen';
import {
  RANKED_GROUPS,
  isHidden,
  orderGroups,
  priorityScore,
  toggleMark,
  type ItemMark
} from '@/lib/command-priority';
import { clock, parsePrefix } from '@/lib/command-rank';
import { hostTitle } from '@/lib/hosts';
import { commands, describeError } from '@/lib/ipc';
import { asArray, issuesFrom } from '@/lib/issue-cache';
import { issueDetailQuery } from '@/lib/issues-queries/detail';
import { useIssueFixtures, useIssueInstances } from '@/lib/issues-queries/core';
import { requestJudgeAll, requestJudgeLast } from '@/lib/judge-bus';
import { parseScope, stepBack, type PaletteScope } from '@/lib/palette-scope';
import {
  instancesQuery,
  localReposQuery,
  mergeRequestCommitsQuery,
  mergeRequestQuery
} from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { requestRefresh } from '@/lib/refresh-request';
import { openRequestReview } from '@/lib/request-review';
import type { SettingEntry } from '@/lib/settings-registry';
import { useShellActions } from '@/lib/shell-context';
import { useShell } from '@/lib/shell-context';
import { useShortcuts } from '@/lib/shortcuts';

import { COMMAND_COPY, CONFLICT_COPY, COPY, PR_COPY, WORK_COPY } from '@/constants';

const MARK_KEYS = [
  ['pin', 'commandPin'],
  ['boost', 'commandBoost'],
  ['lower', 'commandLower'],
  ['hide', 'commandHide']
] as const;

/** Every issue any list has loaded, once each, the newest change first. */
function readCachedIssues(client: QueryClient): Issue[] {
  const seen = new Map<string, Issue>();
  for (const [, cached] of client.getQueriesData<unknown>({
    queryKey: [...queryKeys.issues, 'list']
  })) {
    for (const issue of issuesFrom(cached)) seen.set(`${issue.instanceId}:${issue.id}`, issue);
  }
  return [...seen.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Every shortcut, opened with ?. */
function ShortcutSheet({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const names = COPY.commandMenu.shortcutNames;
  const { label } = useShortcuts();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{COPY.commandMenu.shortcutSheet}</DialogTitle>
        </DialogHeader>
        <ul className='flex flex-col divide-y divide-line-subtle'>
          {(Object.keys(names) as Array<keyof typeof names>)
            .filter((id) => id !== 'devToolbar' || import.meta.env.DEV)
            .map((id) => (
              <li key={id} className='flex items-center gap-3 py-2 text-[13px]'>
                <span className='flex-1'>{names[id]}</span>
                <kbd className='rounded bg-surface-3 px-1.5 py-0.5 font-sans text-xs text-foreground-muted'>
                  {label(id)}
                </kbd>
              </li>
            ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className='mr-1 inline-grid h-[18px] min-w-[18px] place-items-center rounded bg-surface-3 px-1 font-sans text-[11px] text-foreground-muted'>
      {children}
    </kbd>
  );
}

/** Ask for a pull request by its web address or number, then open it. */
function OpenPullDialog({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = COPY.commandMenu.openPull;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const found = await commands.openPullRequest(text);
      // The request may not be in a list yet, so its page reads it from the host.
      await queryClient.invalidateQueries({ queryKey: queryKeys.inbox });
      onOpenChange(false);
      setText('');
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(found.instanceId),
          project: String(found.projectId),
          iid: String(found.iid)
        }
      });
    } catch (error) {
      showError(copy.failed, describeError(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
        </DialogHeader>
        <p className='text-[13px] text-foreground-muted'>{copy.hint}</p>
        <Input
          autoFocus
          value={text}
          placeholder={copy.placeholder}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void submit();
          }}
        />
        <DialogFooter>
          <Button variant='ghost' onClick={() => onOpenChange(false)}>
            {COPY.mr.cancel}
          </Button>
          <Button disabled={busy || !text.trim()} onClick={() => void submit()}>
            {busy ? copy.opening : copy.open}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The ⌘K menu: jump to a screen, a request, an issue or a repo, find a person, or run an action. */
export function CommandMenu() {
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

  const copy = COPY.commandMenu.palette;
  const { prefix, rest } = scoped || choiceFor ? { prefix: null, rest: query } : parsePrefix(query);
  const mode = prefix ?? 'all';
  // Fixed for as long as the menu is open, so the order does not shift under the cursor.

  /** Every item the menu can show, built only while it is open. */
  const entries: Entry[] = [];
  const peopleList: Array<{ name: string; count: number }> = [];
  if (commandMenuOpen && !scoped && !choiceFor) {
    const open = (path: string) => () => void navigate({ to: path });
    const goTo = (id: string, title: string, icon: ReactNode, path: string, words?: string[]) =>
      entries.push({ id: `go:${id}`, group: 'goTo', title, icon, words, onSelect: open(path) });
    goTo('inbox', COPY.sidebar.reviewRequests, <FaInbox />, '/inbox');
    goTo('reviewing', COPY.sidebar.reviewing, <FaInbox />, '/reviewing');
    goTo('mine', COPY.sidebar.mine, <FaCodeBranch />, '/mine');
    goTo('mentions', COPY.sidebar.mentions, <FaInbox />, '/mentions');
    goTo('flagged', COPY.sidebar.flagged, <FaInbox />, '/flagged');
    if (issueHosts.length > 0) {
      goTo('issues', COPY.issues.command.goTo, <FaRegCircle />, '/issues');
    }
    goTo('settings', COPY.sidebar.settings, <FaCog />, '/settings');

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
          title: item.label,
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
      const here = (
        id: string,
        title: string,
        icon: ReactNode,
        onSelect: () => void,
        key?: string
      ) => act(`this:${id}`, title, icon, onSelect, key, 'this');
      here(
        'pipeline',
        COPY.commandMenu.openPipeline,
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
        COPY.commandMenu.openWeb(current.row.iid),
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
  const byId = new Map(entries.map((entry) => [entry.id, entry]));

  /**
   * The entries of a group, best first: pinned, then raised and most used. Hidden ones are left
   * out unless the person typed their name or used a prefix.
   */
  const ordered = (group: EntryGroup) =>
    entries
      .filter((entry) => entry.group === group && !isHidden(entry, priority, rest, prefix ?? ''))
      .map((entry, index) => ({
        entry,
        index,
        score: priorityScore('', entry, priority, learning.learned, prefix ?? '', now)
      }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map((item) => item.entry);

  // Pin, raise, lower or hide the selected item. The same key again clears the mark.
  const markSelected = (mark: ItemMark) => {
    const entry = byId.get(selected.replace(/^recent:/, ''));
    if (!entry || scoped || choiceFor) return;
    const next = toggleMark(priority, entry.id, entry.title, mark);
    setPriority(next);
    announce(COMMAND_COPY.marked(next.items[entry.id]?.mark ?? null, entry.title));
  };
  const markOptions = { preventDefault: true, enableOnFormTags: true, enabled: commandMenuOpen };
  useHotkeys(keys('commandPin'), () => markSelected('pin'), markOptions);
  useHotkeys(keys('commandBoost'), () => markSelected('boost'), markOptions);
  useHotkeys(keys('commandLower'), () => markSelected('lower'), markOptions);
  useHotkeys(keys('commandHide'), () => markSelected('hide'), markOptions);

  const pick = (entry: Entry) => {
    learning.record(entry.id, prefix ?? '');
    if (entry.keepOpen) entry.onSelect();
    else run(entry.onSelect)();
  };
  const shown = SHOWN[mode];
  const recentEntries =
    mode === 'all' && !scoped && !choiceFor && query === ''
      ? learning.recents
          .map((id) => byId.get(id))
          .filter((entry): entry is Entry => entry !== undefined)
          .slice(0, 5)
      : [];
  const headings: Record<(typeof RANKED_GROUPS)[number], string> = {
    this:
      onIssue && issueDetail
        ? issueDetail.issue.key
        : current
          ? COPY.commandMenu.onThis(current.row.iid)
          : '',
    goTo: COPY.commandMenu.goTo,
    requests: COPY.commandMenu.mergeRequests,
    issues: COPY.issues.command.group,
    repos: COPY.commandMenu.repositories,
    focus: COPY.focus.all,
    actions: COPY.commandMenu.actions
  };
  const group = (id: EntryGroup, heading: string) => {
    const list = ordered(id);
    if (!shown.includes(id) || list.length === 0) return null;
    return (
      <CommandGroup key={id} heading={heading}>
        {list.map((entry) => (
          <EntryRow
            key={entry.id}
            entry={entry}
            query={rest}
            onPick={pick}
            mark={priority.items[entry.id]?.mark}
          />
        ))}
      </CommandGroup>
    );
  };

  // The score cmdk sorts by: match, learned use and the priorities. Zero hides the item.
  const filter = (value: string, search: string, words?: string[]) => {
    const parsed = scoped || choiceFor ? { prefix: null, rest: search } : parsePrefix(search);
    const id = value.replace(/^recent:/, '');
    if (byId.get(id)?.group === 'personRequests') return 1;
    return priorityScore(
      parsed.rest,
      {
        id,
        group: byId.get(id)?.group ?? 'actions',
        title: words?.[0] ?? value,
        words: words?.slice(1)
      },
      priority,
      learning.learned,
      parsed.prefix ?? '',
      now
    );
  };
  const preview = byId.get(selected.replace(/^recent:/, ''))?.preview;

  // Tab moves to the first item of the next group, Shift Tab to the previous one.
  const cycleGroup = (delta: 1 | -1) => {
    const groups = [
      ...(listRef.current?.querySelectorAll<HTMLElement>('[cmdk-group]') ?? [])
    ].filter((element) => element.querySelector('[cmdk-item]'));
    if (groups.length === 0) return;
    const at = groups.findIndex((element) =>
      element.querySelector('[cmdk-item][data-selected="true"]')
    );
    const next = groups[(at + delta + groups.length) % groups.length];
    const value = next.querySelector('[cmdk-item]')?.getAttribute('data-value');
    if (value) setSelected(value);
  };

  return (
    <>
      <CommandDialog
        open={commandMenuOpen}
        onOpenChange={(open, details) => {
          // Escape steps back a level before it closes the menu.
          if (!open && details.reason === 'escape-key' && stepBackOrClose()) {
            details.cancel();
            return;
          }
          if (open) setCommandMenuOpen(true);
          else closeMenu();
        }}
        title={COPY.titleBar.search}
        description={COPY.commandMenu.placeholder}
        commandProps={{ filter, value: selected, onValueChange: setSelected }}
      >
        <CommandInput
          value={query}
          onValueChange={changeQuery}
          placeholder={
            choiceFor
              ? COPY.commandMenu.settings.choose(choiceFor.title)
              : scoped
                ? COPY.commandMenu.settings.scopePlaceholder
                : COPY.commandMenu.placeholder
          }
          onKeyDown={(event) => {
            if (event.key === 'Tab' && !choiceFor) {
              event.preventDefault();
              cycleGroup(event.shiftKey ? -1 : 1);
              return;
            }
            // Backspace on an empty box steps back out of a list of options, or out of the scope.
            if (event.key !== 'Backspace' || query !== '') return;
            if (choiceFor) setChoiceFor(null);
            else if (scoped) setOverride('all');
          }}
        />
        {scoped && (
          <div className='flex items-center gap-2 border-b border-line-subtle px-4 py-1.5 text-xs text-foreground-subtle'>
            <span className='rounded bg-surface-3 px-1.5 py-0.5 text-[11px] text-foreground-muted'>
              {COPY.commandMenu.settings.scopeLabel}
            </span>
            {choiceFor && (
              <>
                <span aria-hidden>›</span>
                <span className='text-foreground-muted'>{choiceFor.title}</span>
              </>
            )}
          </div>
        )}
        {prefix && !scoped && (
          <div className='flex items-center gap-2 border-b border-line-subtle px-4 py-1.5 text-xs text-foreground-subtle'>
            <span className='rounded bg-surface-3 px-1.5 py-0.5 font-mono text-[11px] text-foreground-muted'>
              {prefix}
            </span>
            <span>{copy.prefixes.find((item) => item.key === prefix)?.label}</span>
          </div>
        )}
        <CommandList ref={listRef}>
          {!scoped && (
            <CommandEmpty>
              <p className='text-foreground-muted'>
                {prefix === '@' && peopleList.length === 0 && !inboxLoading
                  ? copy.noPeople
                  : copy.noResults(rest.trim() || query)}
              </p>
              <p className='mt-1 text-xs text-foreground-subtle'>{copy.noResultsTip}</p>
            </CommandEmpty>
          )}
          <CommandSettings
            query={query}
            scope={scope}
            choiceFor={choiceFor}
            onChoiceFor={(entry) => {
              setChoiceFor(entry);
              setQuery('');
            }}
            onClose={closeMenu}
            announce={announce}
          />
          {!choiceFor && !scoped && (
            <>
              {recentEntries.length > 0 && (
                <CommandGroup heading={copy.recents}>
                  {recentEntries.map((entry) => (
                    <EntryRow
                      key={entry.id}
                      value={`recent:${entry.id}`}
                      entry={entry}
                      query=''
                      onPick={pick}
                      mark={priority.items[entry.id]?.mark}
                    />
                  ))}
                </CommandGroup>
              )}
              {group('personRequests', copy.requestsOf(rest.split(' ')[0] ?? ''))}
              {group('people', copy.people)}
              {orderGroups(RANKED_GROUPS, priority).map((id) => (
                <Fragment key={id}>
                  {id === 'requests' &&
                    shown.includes('requests') &&
                    inboxLoading &&
                    inbox.length === 0 && (
                      <CommandGroup heading={COPY.commandMenu.mergeRequests}>
                        <div className='px-2 py-3 text-xs text-foreground-subtle' role='status'>
                          {copy.loading}
                        </div>
                      </CommandGroup>
                    )}
                  {group(id, headings[id])}
                  {id === 'goTo' && (mode === 'all' || mode === '>') && (
                    <PersonalCommands query={rest} run={run} />
                  )}
                </Fragment>
              ))}
              {group('help', copy.help)}
            </>
          )}
        </CommandList>
        {preview && (
          <div className='truncate border-t border-line-subtle px-4 py-1.5 text-xs text-foreground-muted'>
            {preview}
          </div>
        )}
        <div className='flex flex-col gap-1.5 border-t border-line px-4 py-2 text-xs text-foreground-subtle'>
          <div className='flex flex-wrap items-center gap-x-4 gap-y-1'>
            <span className='whitespace-nowrap'>
              <Key>↑</Key>
              <Key>↓</Key> {COPY.commandMenu.move}
            </span>
            <span className='whitespace-nowrap'>
              <Key>↵</Key> {COPY.commandMenu.run}
            </span>
            <span className='whitespace-nowrap'>
              <Key>Tab</Key> {copy.groups}
            </span>
            <span className='whitespace-nowrap'>
              <Key>Esc</Key>{' '}
              {choiceFor || (scoped && scopeOrigin === 'typed')
                ? COPY.commandMenu.settings.stepBack
                : COPY.commandMenu.close}
            </span>
            {!scoped && !choiceFor && (
              <span className='ml-auto flex flex-wrap items-center gap-x-3 gap-y-1'>
                {MARK_KEYS.map(([mark, id]) => (
                  <span key={mark} className='whitespace-nowrap'>
                    <Key>{label(id)}</Key>
                    {COMMAND_COPY.keys[mark]}
                  </span>
                ))}
              </span>
            )}
          </div>
          <span className='leading-snug' role='status' aria-live='polite'>
            {status ||
              (scoped
                ? COPY.commandMenu.settings.scopeFooter
                : query === ''
                  ? COPY.commandMenu.settings.scopeTip
                  : COPY.commandMenu.shortcutsHint)}
          </span>
        </div>
      </CommandDialog>
      <ShortcutSheet open={sheetOpen} onOpenChange={setSheetOpen} />
      <OpenPullDialog open={openPullOpen} onOpenChange={setOpenPullOpen} />
    </>
  );
}
