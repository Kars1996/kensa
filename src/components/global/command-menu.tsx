import { useEffect, useRef, useState, type ReactNode } from 'react';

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
  FaRegCircle,
  FaPlus,
  FaCodeBranch,
  FaMagic,
  FaRegCopy,
  FaRegStickyNote,
  FaTerminal,
  FaUserPlus
} from 'react-icons/fa';

import { FIND_EVENT } from '@/components/diff/use-diff-find';
import { CommandSettings } from '@/components/global/command-menu-settings';
import { toast } from '@/components/global/toaster';
import { PersonalCommands } from '@/components/personal/command-items';
import { Button } from '@/components/ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { openCreateIssue } from '@/hooks/use-create-issue';
import { openCreatePr } from '@/hooks/use-create-pr';
import { useFocus, useInboxRows } from '@/hooks/use-focus';
import { openHandover } from '@/hooks/use-handover';
import { useRefMark } from '@/hooks/use-ref-mark';
import { openWorkFlow } from '@/hooks/use-work-flow';
import type { Issue, MergeRequestRow } from '@/lib/bindings.gen';
import { hostTitle } from '@/lib/hosts';
import { commands, describeError } from '@/lib/ipc';
import { asArray, issuesFrom } from '@/lib/issue-cache';
import { issueDetailQuery, useIssueFixtures, useIssueInstances } from '@/lib/issues-queries';
import { requestJudgeAll, requestJudgeLast } from '@/lib/judge-bus';
import { parseScope, stepBack, type PaletteScope } from '@/lib/palette-scope';
import {
  instancesQuery,
  localReposQuery,
  mergeRequestCommitsQuery,
  mergeRequestQuery
} from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { openRequestReview } from '@/lib/request-review';
import type { SettingEntry } from '@/lib/settings-registry';
import { useShellActions } from '@/lib/shell-context';
import { useShell } from '@/lib/shell-context';
import { useShortcuts } from '@/lib/shortcuts';

import { CONFLICT_COPY, COPY, PR_COPY, WORK_COPY } from '@/constants';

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

type ActionProps = { icon: ReactNode; label: string; shortcut?: string; onSelect: () => void };

function Action({ icon, label, shortcut, onSelect }: ActionProps) {
  return (
    <CommandItem value={label} onSelect={onSelect}>
      {icon}
      <span>{label}</span>
      {shortcut && <CommandShortcut>{shortcut}</CommandShortcut>}
    </CommandItem>
  );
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

/** The ⌘K menu: jump to a screen or a local repo, or run an action. */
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
  const { data: inboxData } = useInboxRows();
  const inbox = asArray<MergeRequestRow>(inboxData);
  const refMark = useRefMark();
  const { instances: issueHosts } = useIssueInstances();
  // Issues come from the lists the page already loaded, so opening the menu asks no host anything.
  const cachedIssues =
    commandMenuOpen && issueHosts.length > 0 ? readCachedIssues(queryClient) : [];
  const { focus, setFocus, instances: focusable } = useFocus();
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
    setCommandMenuOpen(false);
    setQuery('');
    setChoiceFor(null);
    setOverride(null);
  };
  // Close first so the menu is gone before the action runs.
  const run = (action: () => void) => () => {
    closeMenu();
    action();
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
        <CommandList>
          {!scoped && <CommandEmpty>{COPY.commandMenu.empty}</CommandEmpty>}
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
              {onMergeRequest && current && (
                <CommandGroup heading={COPY.commandMenu.onThis(current.row.iid)}>
                  <Action
                    icon={<FaPlay />}
                    label={COPY.commandMenu.openPipeline}
                    onSelect={run(
                      () =>
                        void navigate({
                          to: '/mr/$instance/$project/$iid/pipeline',
                          params: {
                            instance: params.instance!,
                            project: params.project!,
                            iid: params.iid!
                          }
                        })
                    )}
                  />
                  <Action
                    icon={<FaCodeBranch />}
                    label={WORK_COPY.workOn}
                    shortcut={label('checkOut')}
                    onSelect={run(workOnRequest)}
                  />
                  <Action
                    icon={<FaRegStickyNote />}
                    label={WORK_COPY.handover}
                    onSelect={run(() =>
                      openHandover({
                        kind: 'request',
                        instanceId: current.row.instanceId,
                        projectId: current.row.projectId,
                        iid: current.row.iid
                      })
                    )}
                  />
                  <Action
                    icon={<FaMagic />}
                    label={WORK_COPY.judge.batch.all}
                    onSelect={run(() => requestJudgeAll())}
                  />
                  <Action
                    icon={<FaMagic />}
                    label={WORK_COPY.judge.command}
                    onSelect={run(() => {
                      if (!requestJudgeLast()) toast(WORK_COPY.judge.commandNone);
                    })}
                  />
                  {current.row.hasConflicts && current.state === 'opened' && (
                    <Action
                      icon={<FaCodeBranch />}
                      label={CONFLICT_COPY.menu}
                      onSelect={run(
                        () =>
                          void navigate({
                            to: '/mr/$instance/$project/$iid/conflicts',
                            params: {
                              instance: params.instance!,
                              project: params.project!,
                              iid: params.iid!
                            }
                          })
                      )}
                    />
                  )}
                  {lastCommit && (
                    <Action
                      icon={<FaRegCopy />}
                      label={COPY.commandMenu.cherryPick(lastCommit.shortSha)}
                      onSelect={run(() => void cherryPick())}
                    />
                  )}
                  {current.state === 'opened' && (
                    <Action
                      icon={<FaUserPlus />}
                      label={COPY.mr.people.requestReviewFrom}
                      shortcut={label('requestReview')}
                      onSelect={run(openRequestReview)}
                    />
                  )}
                  <Action
                    icon={<FaExternalLinkAlt />}
                    label={COPY.commandMenu.openWeb(current.row.iid)}
                    shortcut={label('openWeb')}
                    onSelect={run(() => void openUrl(current.row.webUrl))}
                  />
                </CommandGroup>
              )}
              {onIssue && issueDetail && (
                <CommandGroup heading={issueDetail.issue.key}>
                  <Action
                    icon={<FaCodeBranch />}
                    label={WORK_COPY.workOn}
                    onSelect={run(() =>
                      openWorkFlow({
                        kind: 'issue',
                        instanceId: issueDetail.issue.instanceId,
                        id: issueDetail.issue.id,
                        key: issueDetail.issue.key,
                        title: issueDetail.issue.title,
                        issueKind: issueDetail.issue.kind,
                        project: issueDetail.issue.project
                      })
                    )}
                  />
                  <Action
                    icon={<FaRegStickyNote />}
                    label={WORK_COPY.handover}
                    onSelect={run(() =>
                      openHandover({
                        kind: 'issue',
                        instanceId: issueDetail.issue.instanceId,
                        id: issueDetail.issue.id
                      })
                    )}
                  />
                </CommandGroup>
              )}
              <CommandGroup heading={COPY.commandMenu.goTo}>
                <Action
                  icon={<FaInbox />}
                  label={COPY.sidebar.reviewRequests}
                  onSelect={run(() => void navigate({ to: '/inbox' }))}
                />
                {issueHosts.length > 0 && (
                  <Action
                    icon={<FaRegCircle />}
                    label={COPY.issues.command.goTo}
                    onSelect={run(() => void navigate({ to: '/issues' }))}
                  />
                )}
                <Action
                  icon={<FaCog />}
                  label={COPY.sidebar.settings}
                  onSelect={run(() => void navigate({ to: '/settings' }))}
                />
              </CommandGroup>
              <PersonalCommands query={query} run={run} />
              {inbox.length > 0 && (
                <CommandGroup heading={COPY.commandMenu.mergeRequests}>
                  {inbox.slice(0, 40).map((row) => (
                    <CommandItem
                      key={`${row.instanceId}:${row.projectId}:${row.iid}`}
                      value={`${refMark(row.instanceId, row.iid)} ${row.title} ${row.projectPath}`}
                      onSelect={run(
                        () =>
                          void navigate({
                            to: '/mr/$instance/$project/$iid',
                            params: {
                              instance: String(row.instanceId),
                              project: String(row.projectId),
                              iid: String(row.iid)
                            }
                          })
                      )}
                    >
                      <FaCodeBranch />
                      <span className='font-mono text-xs text-foreground-subtle'>
                        {refMark(row.instanceId, row.iid)}
                      </span>
                      <span className='min-w-0 flex-1 truncate'>{row.title}</span>
                      <span className='shrink-0 text-xs text-foreground-subtle'>
                        {row.projectPath.split('/').pop()}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {cachedIssues.length > 0 && (
                <CommandGroup heading={COPY.issues.command.group}>
                  {cachedIssues.slice(0, 60).map((issue) => (
                    <CommandItem
                      key={`${issue.instanceId}:${issue.id}`}
                      value={`${issue.key} ${issue.title} ${issue.project}`}
                      onSelect={run(
                        () =>
                          void navigate({
                            to: '/issues/$instance/$id',
                            params: { instance: String(issue.instanceId), id: String(issue.id) }
                          })
                      )}
                    >
                      <FaRegCircle />
                      <span className='font-mono text-xs text-foreground-subtle'>{issue.key}</span>
                      <span className='min-w-0 flex-1 truncate'>{issue.title}</span>
                      <span className='shrink-0 text-xs text-foreground-subtle'>{issue.state}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {repos.length > 0 && (
                <CommandGroup heading={COPY.commandMenu.repositories}>
                  {repos.map((repo) => (
                    <Action
                      key={repo.id}
                      icon={<FaFolderOpen />}
                      label={repo.name}
                      onSelect={run(
                        () =>
                          void navigate({
                            to: '/local/$repo/changes',
                            params: { repo: String(repo.id) }
                          })
                      )}
                    />
                  ))}
                </CommandGroup>
              )}
              {focusable.length > 1 && (
                <CommandGroup heading={COPY.focus.all}>
                  {focus !== 0 && (
                    <Action
                      icon={<FaPlay />}
                      label={COPY.focus.all}
                      onSelect={run(() => setFocus(0))}
                    />
                  )}
                  {focusable
                    .filter((instance) => instance.id !== focus)
                    .map((instance) => (
                      <Action
                        key={instance.id}
                        icon={<FaPlay />}
                        label={COPY.focus.focusOn(hostTitle(instance))}
                        onSelect={run(() => setFocus(instance.id))}
                      />
                    ))}
                </CommandGroup>
              )}
              <CommandGroup heading={COPY.commandMenu.actions}>
                {issueHosts.length > 0 && (
                  <Action
                    icon={<FaPlus />}
                    label={COPY.issues.command.create}
                    shortcut={label('issueCreate')}
                    onSelect={run(() => openCreateIssue())}
                  />
                )}
                {(onMergeRequest || params.repo) && (
                  <Action
                    icon={<FaSearch />}
                    label={COPY.diffFind.command}
                    shortcut={label('findInDiff')}
                    onSelect={run(() => {
                      // Wait for the menu to close, so the bar can take the focus.
                      setTimeout(() => window.dispatchEvent(new Event(FIND_EVENT)), 50);
                    })}
                  />
                )}
                {params.repo && !Number.isNaN(Number(params.repo)) && (
                  <Action
                    icon={<FaCodeBranch />}
                    label={PR_COPY.command}
                    shortcut={label('createPullRequest')}
                    onSelect={run(() => openCreatePr({ repoId: Number(params.repo) }))}
                  />
                )}
                {instances.some((instance) => instance.kind === 'azure') && (
                  <Action
                    icon={<FaCodeBranch />}
                    label={COPY.commandMenu.openPull.action}
                    onSelect={run(() => setOpenPullOpen(true))}
                  />
                )}
                <Action
                  icon={<FaPlus />}
                  label={COPY.localRepo.addEllipsis}
                  onSelect={run(addLocalRepo)}
                />
                <Action
                  icon={<FaColumns />}
                  label={COPY.commandMenu.toggleSidebar}
                  shortcut={label('toggleSidebar')}
                  onSelect={run(toggleSidebar)}
                />
                {import.meta.env.DEV && (
                  <Action
                    icon={<FaTerminal />}
                    label={COPY.commandMenu.toggleDevToolbar}
                    shortcut={label('devToolbar')}
                    onSelect={run(toggleDevToolbar)}
                  />
                )}
              </CommandGroup>
            </>
          )}
        </CommandList>
        <div className='flex items-center gap-4 border-t border-line px-4 py-2 text-xs text-foreground-subtle'>
          <span>
            <Key>↑</Key>
            <Key>↓</Key> {COPY.commandMenu.move}
          </span>
          <span>
            <Key>↵</Key> {COPY.commandMenu.run}
          </span>
          <span>
            <Key>Esc</Key>{' '}
            {choiceFor || (scoped && scopeOrigin === 'typed')
              ? COPY.commandMenu.settings.stepBack
              : COPY.commandMenu.close}
          </span>
          <span className='ml-auto' role='status' aria-live='polite'>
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
