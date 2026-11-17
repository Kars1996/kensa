import type { ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { FaCog, FaColumns, FaFolderOpen, FaInbox, FaPlus, FaTerminal } from 'react-icons/fa';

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
import { localReposQuery } from '@/lib/queries';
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

/** The ⌘K menu: jump to a screen or a local repo, or run an action. */
export function CommandMenu() {
  const { commandMenuOpen, setCommandMenuOpen, toggleSidebar, toggleDevToolbar, addLocalRepo } =
    useShell();
  const navigate = useNavigate();
  const { data: repos = [] } = useQuery(localReposQuery);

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
    </CommandDialog>
  );
}
