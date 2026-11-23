import type { ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import {
  FaCog,
  FaColumns,
  FaExternalLinkAlt,
  FaFolderOpen,
  FaInbox,
  FaPlay,
  FaPlus,
  FaCodeBranch,
  FaTerminal
} from 'react-icons/fa';

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut
} from '@/components/ui/command';
import { shortcutLabel } from '@/lib/platform';
import { inboxQuery, localReposQuery, mergeRequestQuery } from '@/lib/queries';
import { useShell } from '@/lib/shell-context';

import { COPY, SHORTCUTS } from '@/constants';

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

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className='mr-1 inline-grid h-[18px] min-w-[18px] place-items-center rounded bg-white/8 px-1 font-sans text-[11px] text-foreground-muted'>
      {children}
    </kbd>
  );
}

/** The ⌘K menu: jump to a screen or a local repo, or run an action. */
export function CommandMenu() {
  const { commandMenuOpen, setCommandMenuOpen, toggleSidebar, toggleDevToolbar, addLocalRepo } =
    useShell();
  const navigate = useNavigate();
  const { data: repos = [] } = useQuery(localReposQuery);
  const { data: inbox = [] } = useQuery(inboxQuery);
  // On a merge request page the menu offers what can be done to that request.
  const params = useParams({ strict: false }) as {
    instance?: string;
    project?: string;
    iid?: string;
  };
  const onMergeRequest = params.instance && params.project && params.iid;
  const { data: current } = useQuery({
    ...mergeRequestQuery(Number(params.instance), Number(params.project), Number(params.iid)),
    enabled: Boolean(onMergeRequest)
  });

  // Close first so the menu is gone before the action runs.
  const run = (action: () => void) => () => {
    setCommandMenuOpen(false);
    action();
  };

  return (
    <CommandDialog
      open={commandMenuOpen}
      onOpenChange={setCommandMenuOpen}
      title={COPY.titleBar.search}
      description={COPY.commandMenu.placeholder}
    >
      <CommandInput placeholder={COPY.commandMenu.placeholder} />
      <CommandList>
        <CommandEmpty>{COPY.commandMenu.empty}</CommandEmpty>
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
              icon={<FaExternalLinkAlt />}
              label={COPY.commandMenu.openWeb(current.row.iid)}
              onSelect={run(() => void openUrl(current.row.webUrl))}
            />
          </CommandGroup>
        )}
        <CommandGroup heading={COPY.commandMenu.goTo}>
          <Action
            icon={<FaInbox />}
            label={COPY.sidebar.reviewRequests}
            onSelect={run(() => void navigate({ to: '/inbox' }))}
          />
          <Action
            icon={<FaCog />}
            label={COPY.sidebar.settings}
            onSelect={run(() => void navigate({ to: '/settings' }))}
          />
        </CommandGroup>
        {inbox.length > 0 && (
          <CommandGroup heading={COPY.commandMenu.mergeRequests}>
            {inbox.slice(0, 40).map((row) => (
              <CommandItem
                key={`${row.instanceId}:${row.projectId}:${row.iid}`}
                value={`!${row.iid} ${row.title} ${row.projectPath}`}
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
                <span className='font-mono text-xs text-foreground-subtle'>!{row.iid}</span>
                <span className='min-w-0 flex-1 truncate'>{row.title}</span>
                <span className='shrink-0 text-xs text-foreground-subtle'>
                  {row.projectPath.split('/').pop()}
                </span>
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
                    void navigate({ to: '/local/$repo/changes', params: { repo: String(repo.id) } })
                )}
              />
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading={COPY.commandMenu.actions}>
          <Action
            icon={<FaPlus />}
            label={COPY.localRepo.addEllipsis}
            onSelect={run(addLocalRepo)}
          />
          <Action
            icon={<FaColumns />}
            label={COPY.commandMenu.toggleSidebar}
            shortcut={shortcutLabel(SHORTCUTS.toggleSidebar)}
            onSelect={run(toggleSidebar)}
          />
          {import.meta.env.DEV && (
            <Action
              icon={<FaTerminal />}
              label={COPY.commandMenu.toggleDevToolbar}
              shortcut={shortcutLabel(SHORTCUTS.devToolbar)}
              onSelect={run(toggleDevToolbar)}
            />
          )}
        </CommandGroup>
      </CommandList>
      <div className='flex items-center gap-4 border-t border-white/7 px-4 py-2 text-xs text-foreground-subtle'>
        <span>
          <Key>↑</Key>
          <Key>↓</Key> {COPY.commandMenu.move}
        </span>
        <span>
          <Key>↵</Key> {COPY.commandMenu.run}
        </span>
        <span>
          <Key>Esc</Key> {COPY.commandMenu.close}
        </span>
      </div>
    </CommandDialog>
  );
}
