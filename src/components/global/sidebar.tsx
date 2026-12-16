import { useCallback, useState, type PointerEvent as ReactPointerEvent } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { openPath } from '@tauri-apps/plugin-opener';
import { AnimatePresence, motion } from 'motion/react';
import type { IconType } from 'react-icons';
import { FaCloudDownloadAlt, FaChevronRight, FaCog, FaFolderOpen, FaPlus } from 'react-icons/fa';

import { AccountSwitcher } from '@/components/global/account-switcher';
import { Avatar } from '@/components/global/avatar';
import { CloneDialog } from '@/components/global/clone-dialog';
import { CustomizeSidebarDialog } from '@/components/global/customize-sidebar';
import { Private } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem
} from '@/components/ui/sidebar';
import { useInboxCounts } from '@/hooks/use-inbox-counts';
import { EMPTY_SYNC, INBOX_SYNC_KEY, type InboxSyncState } from '@/hooks/use-inbox-sync';
import { useOpenInEditor } from '@/hooks/use-open-in-editor';
import { useProfile } from '@/hooks/use-profile';
import { useRemoteLink } from '@/hooks/use-remote-link';
import { useSetting } from '@/hooks/use-setting';
import { useSidebarPeek } from '@/hooks/use-sidebar-peek';
import { formatAge } from '@/lib/format';
import { commands } from '@/lib/ipc';
import { useIssueInstances } from '@/lib/issues-queries/core';
import { useOpenTodoCount } from '@/lib/personal-queries';
import { isMac } from '@/lib/platform';
import { instancesQuery, localReposQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';
import { SIDEBAR_REPOS, sortPages, type Visibility } from '@/lib/sidebar-items';
import { clampSidebarWidth } from '@/lib/sidebar-width';
import { cn } from '@/lib/utils';

import { COPY, SIDEBAR_COLLAPSE_AT, SIDEBAR_WIDTH } from '@/constants';

import { SidebarTopRowMac } from './title-bar-mac';

const DRAG_THRESHOLD = 3;
const HIGHLIGHT_TOP = isMac ? 22 : 14;
const HIGHLIGHT_BOTTOM = 22;

const NAV_BUTTON_CLASS = cn(
  'h-8 gap-2.5 rounded-lg px-2.5 text-[13px] text-foreground-muted',
  'hover:bg-sidebar-accent hover:text-foreground',
  // The top line is the design's sheen: a 1px highlight on the active row.
  'data-active:bg-sidebar-active data-active:font-medium data-active:text-foreground',
  'data-active:shadow-[inset_0_1px_0_color-mix(in_srgb,var(--color-white)_4%,transparent)]'
);

type ItemProps = {
  to:
    | '/inbox'
    | '/reviewing'
    | '/mine'
    | '/mentions'
    | '/flagged'
    | '/issues'
    | '/todos'
    | '/settings';
  icon: IconType;
  label: string;
  count?: number;
  /** A red dot: something here has not been looked at. */
  attention?: boolean;
  /** Set on the pages that can be customised. Right-click then offers visibility. */
  pageId?: string;
  onCustomize?: () => void;
};

function SidebarItem({ to, icon: Icon, label, count, attention, pageId, onCustomize }: ItemProps) {
  const { pathname } = useLocation();
  const [visibility, setVisibility] = useSetting('sidebarVisibility');
  const [badge] = useSetting('sidebarBadge');
  const active = pathname === to || pathname.startsWith(`${to}/`);
  const mode: Visibility = (pageId ? visibility[pageId] : undefined) ?? 'always';
  const is = (value: Visibility) => mode === value;
  const choose = (value: Visibility) => pageId && setVisibility({ ...visibility, [pageId]: value });
  const has = (count ?? 0) > 0 || Boolean(attention);
  // A page set to "when it has items" stays while you are on it, so it does not vanish under you.
  if (mode === 'never' || (mode === 'active' && !has && !active)) return null;
  return (
    <RowMenu
      items={() => [
        {
          label: COPY.sidebar.customize.visibility,
          hidden: !pageId,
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
        {
          label: COPY.sidebar.customize.open,
          onSelect: () => onCustomize?.()
        }
      ]}
    >
      <SidebarMenuItem>
        <SidebarMenuButton
          isActive={active}
          render={<Link to={to} data-tab-path={to} data-tab-title={label} data-tab-link />}
          className={NAV_BUTTON_CLASS}
        >
          <Icon size={14} />
          <span className='flex-1 truncate'>{label}</span>
          {attention && (
            <span
              aria-label={COPY.sidebar.unread}
              className='size-2 shrink-0 rounded-full bg-negative shadow-[0_0_0_2px_var(--sidebar)]'
            />
          )}
          {badge === 'count' && count !== undefined && count > 0 && (
            <span className='text-xs text-foreground-subtle tabular-nums'>{count}</span>
          )}
          {badge === 'dot' && !attention && count !== undefined && count > 0 && (
            <span className='size-1.5 shrink-0 rounded-full bg-foreground-subtle' />
          )}
        </SidebarMenuButton>
      </SidebarMenuItem>
    </RowMenu>
  );
}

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

function LocalRepos({ onCustomize }: { onCustomize: () => void }) {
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

function ResizeHandle() {
  const { setSidebarCollapsed, setSidebarWidth, setSidebarDragging } = useShellActions();

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const handle = event.currentTarget;
      handle.setPointerCapture(event.pointerId);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      const startX = event.clientX;
      let rawX = startX;
      let moved = false;
      const wrapper = document.querySelector<HTMLElement>('[data-slot="sidebar-wrapper"]');

      const onMove = (moveEvent: PointerEvent) => {
        rawX = moveEvent.clientX;
        if (!moved && Math.abs(rawX - startX) < DRAG_THRESHOLD) return;
        moved = true;
        setSidebarDragging(true);
        // Write the width straight to the page. React renders once, when the drag ends.
        wrapper?.style.setProperty('--sidebar-width', `${clampSidebarWidth(rawX)}px`);
      };
      const end = () => {
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
        document.body.style.removeProperty('cursor');
        document.body.style.removeProperty('user-select');
        setSidebarDragging(false);
        // A press without a drag is a click: collapse.
        if (!moved || rawX < SIDEBAR_COLLAPSE_AT) setSidebarCollapsed(true);
        else setSidebarWidth(rawX);
      };
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    },
    [setSidebarCollapsed, setSidebarDragging, setSidebarWidth]
  );

  return (
    <div
      role='separator'
      aria-orientation='vertical'
      aria-label={COPY.sidebar.resize}
      onPointerDown={onPointerDown}
      onDoubleClick={() => setSidebarWidth(SIDEBAR_WIDTH)}
      className='group/handle absolute inset-y-0 right-0 z-30 w-1.5 cursor-col-resize touch-none group-data-[collapsible=offcanvas]:pointer-events-none group-data-[collapsible=offcanvas]:hidden'
    >
      <span
        style={{ top: HIGHLIGHT_TOP, bottom: HIGHLIGHT_BOTTOM }}
        className='absolute right-0 w-px bg-transparent transition-colors duration-150 group-hover/handle:bg-white/20 group-active/handle:bg-info/60'
      />
    </div>
  );
}

/** The state of the connection and the last refresh of the inbox. */
function SyncStatus() {
  const { data: instances = [] } = useQuery(instancesQuery);
  const { data: sync = EMPTY_SYNC } = useQuery<InboxSyncState>({
    queryKey: INBOX_SYNC_KEY,
    queryFn: () => EMPTY_SYNC,
    staleTime: Infinity
  });
  const failed = sync.errors.length > 0;
  const label =
    instances.length === 0
      ? COPY.sidebar.notSynced
      : failed
        ? COPY.sync.failed
        : sync.running || sync.at === null
          ? COPY.inbox.refreshing
          : COPY.sync.ago(formatAge(sync.at / 1000));
  return (
    <div
      data-tip={sync.errors.join(' · ')}
      className='flex h-8 items-center gap-2 rounded-lg bg-well px-2.5 text-xs text-foreground-muted ring-1 ring-line-subtle'
    >
      <span
        className={cn(
          'size-1.5 rounded-full',
          instances.length === 0 ? 'bg-foreground-subtle' : failed ? 'bg-negative' : 'bg-positive'
        )}
      />
      {label}
    </div>
  );
}

/** The user's name and picture at the foot of the sidebar. It opens the profile settings. */
function ProfileChip() {
  const profile = useProfile();
  if (!profile.name) return null;
  return (
    <Link
      to='/settings/profile'
      className='flex h-9 items-center gap-2.5 rounded-lg px-2 text-[13px] text-foreground-muted transition-colors hover:bg-surface-1 hover:text-foreground'
    >
      <Avatar name={profile.name} instanceId={profile.instanceId} src={profile.avatar} size={22} />
      <span className='min-w-0 truncate'>
        <Private kind='name'>{profile.name}</Private>
      </span>
    </Link>
  );
}

export function Sidebar() {
  const counts = useInboxCounts();
  const { instances: issueHosts } = useIssueInstances();
  const [order] = useSetting('sidebarOrder');
  const [customizing, setCustomizing] = useState(false);
  const [todoBadge] = useSetting('personalBadge');
  const openTodos = useOpenTodoCount();
  const numbers: Record<string, number> = {
    inbox: counts.review,
    reviewing: counts.reviewing,
    mine: counts.mine,
    mentions: counts.mentions,
    flagged: counts.flagged,
    todos: todoBadge ? openTodos : 0
  };
  const attention: Record<string, boolean> = {
    inbox: counts.unreadReview,
    mentions: counts.unreadMentions
  };
  const { active, edge, props: peekProps } = useSidebarPeek();
  return (
    <>
      {active && (
        // The hot zone starts 3px in from the window edge. The outermost pixels belong to the
        // operating system, which uses them to resize the window, so the pointer there never
        // reaches the page. It sits under the sidebar (z-9) and does not cover the title bar.
        <div
          aria-hidden
          data-slot='sidebar-edge'
          {...edge}
          style={{
            top: isMac ? 0 : 'var(--shell-top, 0px)',
            bottom: 'var(--shell-bottom, 0px)'
          }}
          className='fixed left-[3px] z-[9] w-2'
        />
      )}
      <SidebarRoot
        aria-label={COPY.sidebar.label}
        {...peekProps}
        className='data-peek:shadow-[8px_0_32px_rgb(0_0_0/0.35)]'
      >
        <SidebarHeader className='p-2 pb-0'>
          {isMac && <SidebarTopRowMac />}
          {isMac && <div className='h-1.5' />}
          <AccountSwitcher />
        </SidebarHeader>
        <SidebarContent className='p-2'>
          <RowMenu
            className='flex min-h-full flex-1 flex-col'
            items={() => [
              { label: COPY.sidebar.customize.open, onSelect: () => setCustomizing(true) }
            ]}
          >
            <SidebarGroup className='p-0'>
              <SidebarMenu className='gap-0.5'>
                {sortPages(order)
                  // Issues only show once a connected account can have them.
                  .filter((page) => page.id !== 'issues' || issueHosts.length > 0)
                  .map((page) => (
                    <SidebarItem
                      key={page.id}
                      to={page.to}
                      pageId={page.id}
                      icon={page.icon}
                      label={page.label}
                      count={numbers[page.id]}
                      attention={attention[page.id]}
                      onCustomize={() => setCustomizing(true)}
                    />
                  ))}
                <SidebarItem
                  to='/settings'
                  icon={FaCog}
                  label={COPY.sidebar.settings}
                  onCustomize={() => setCustomizing(true)}
                />
              </SidebarMenu>
            </SidebarGroup>
            <LocalRepos onCustomize={() => setCustomizing(true)} />
          </RowMenu>
        </SidebarContent>
        <SidebarFooter className='p-2'>
          <ProfileChip />
          <RowMenu
            items={() => [
              { label: COPY.sidebar.customize.open, onSelect: () => setCustomizing(true) }
            ]}
          >
            <SyncStatus />
          </RowMenu>
        </SidebarFooter>
        <ResizeHandle />
        <CustomizeSidebarDialog open={customizing} onOpenChange={setCustomizing} />
      </SidebarRoot>
    </>
  );
}
