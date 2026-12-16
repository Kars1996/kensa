import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { openPath } from '@tauri-apps/plugin-opener';
import { AnimatePresence, motion } from 'motion/react';
import { FaCloudDownloadAlt, FaChevronRight, FaFolderOpen, FaPlus } from 'react-icons/fa';

import { CloneDialog } from '@/components/global/clone-dialog';
import { Private } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem
} from '@/components/ui/sidebar';
import { useOpenInEditor } from '@/hooks/use-open-in-editor';
import { useRemoteLink } from '@/hooks/use-remote-link';
import { useSetting } from '@/hooks/use-setting';
import { commands } from '@/lib/ipc';
import { localReposQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';
import { SIDEBAR_REPOS, type Visibility } from '@/lib/sidebar-items';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { NAV_BUTTON_CLASS } from './sidebar-item';

export const DRAG_THRESHOLD = 3;

function RepoItem({
  id,
  name,
  path,
  onCustomize
}: {
  id: number;
  name: string;
  path: string;
  onCustomize: () => void;
}) {
  const { pathname } = useLocation();
  const openInEditor = useOpenInEditor(id);
  const remote = useRemoteLink(id);
  const [editor] = useSetting('editor');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // Taking a clone out of the list does not touch the folder on disk.
  const remove = useMutation({
    mutationFn: () => commands.removeLocalRepo(id),
    onSuccess: async () => {
      if (active) await navigate({ to: '/inbox' });
      await queryClient.invalidateQueries({ queryKey: queryKeys.localRepos });
    }
  });
  const to = `/local/${id}`;
  const active = pathname === to || pathname.startsWith(`${to}/`);
  return (
    <RowMenu
      items={() => [
        {
          label: COPY.editorOpen.openIn(COPY.editorOpen.names[editor]),
          onSelect: () => void openInEditor()
        },
        { label: remote.label, hidden: !remote.url, onSelect: remote.open },
        { label: COPY.editorOpen.openFolder, onSelect: () => void openPath(path) },
        {
          label: COPY.editorOpen.copyPath,
          onSelect: () => void navigator.clipboard.writeText(path)
        },
        'separator',
        { label: COPY.sidebar.customize.open, onSelect: onCustomize },
        { label: COPY.sidebar.removeRepo, destructive: true, onSelect: () => remove.mutate() }
      ]}
    >
      <SidebarMenuItem>
        <SidebarMenuButton
          isActive={active}
          render={
            <Link
              to='/local/$repo/changes'
              params={{ repo: String(id) }}
              data-tab-path={`/local/${id}/changes`}
              data-tab-title={name}
              data-tab-link
            />
          }
          className={NAV_BUTTON_CLASS}
        >
          <FaFolderOpen size={14} />
          <span>
            <Private kind='path'>{name}</Private>
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </RowMenu>
  );
}

export function LocalRepos({ onCustomize }: { onCustomize: () => void }) {
  const { addLocalRepo } = useShellActions();
  const { data: repos = [] } = useQuery(localReposQuery);
  const [visibility, setVisibility] = useSetting('sidebarVisibility');
  const mode: Visibility = visibility[SIDEBAR_REPOS.id] ?? 'always';
  const is = (value: Visibility) => mode === value;
  const [open, setOpen] = useSetting('localReposOpen');
  const [cloning, setCloning] = useState(false);
  if (mode === 'never' || (mode === 'active' && repos.length === 0)) return null;
  const choose = (value: Visibility) => setVisibility({ ...visibility, [SIDEBAR_REPOS.id]: value });
  return (
    <SidebarGroup className='mt-3 p-0'>
      <RowMenu
        items={() => [
          {
            label: COPY.sidebar.customize.visibility,
            submenu: [
              {
                label: COPY.sidebar.customize.always,
                checked: is('always'),
                onSelect: () => choose('always')
              },
              {
                label: COPY.sidebar.customize.active,
                checked: is('active'),
                onSelect: () => choose('active')
              },
              {
                label: COPY.sidebar.customize.never,
                checked: is('never'),
                onSelect: () => choose('never')
              }
            ]
          },
          { label: COPY.sidebar.customize.open, onSelect: onCustomize }
        ]}
      >
        <div className='group/section relative flex h-7 items-center'>
          <button
            type='button'
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className='flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-foreground-subtle transition-colors outline-none hover:text-foreground'
          >
            <FaChevronRight
              size={9}
              className={cn('shrink-0 transition-transform duration-200', open && 'rotate-90')}
            />
            <span className='truncate'>{COPY.localRepo.section}</span>
          </button>
          <button
            type='button'
            data-tip={COPY.clone.open}
            aria-label={COPY.clone.open}
            onClick={() => setCloning(true)}
            className='grid size-5 place-items-center rounded-md text-foreground-subtle opacity-0 transition-[opacity,background-color,color] outline-none group-focus-within/section:opacity-100 group-hover/section:opacity-100 hover:bg-surface-3 hover:text-foreground'
          >
            <FaCloudDownloadAlt size={10} />
          </button>
          <button
            type='button'
            data-tip={COPY.localRepo.add}
            aria-label={COPY.localRepo.add}
            onClick={addLocalRepo}
            className='mr-1 grid size-5 place-items-center rounded-md text-foreground-subtle opacity-0 transition-[opacity,background-color,color] outline-none group-focus-within/section:opacity-100 group-hover/section:opacity-100 hover:bg-surface-3 hover:text-foreground'
          >
            <FaPlus size={9} />
          </button>
        </div>
      </RowMenu>
      <CloneDialog open={cloning} onOpenChange={setCloning} />
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className='overflow-hidden'
          >
            <SidebarMenu className='gap-0.5 pt-0.5'>
              {repos.map((repo) => (
                <RepoItem
                  key={repo.id}
                  id={repo.id}
                  name={repo.name}
                  path={repo.path}
                  onCustomize={onCustomize}
                />
              ))}
            </SidebarMenu>
          </motion.div>
        )}
      </AnimatePresence>
    </SidebarGroup>
  );
}
