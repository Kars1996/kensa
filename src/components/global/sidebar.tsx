import { useState } from 'react';

import { Link } from '@tanstack/react-router';
import { FaCog } from 'react-icons/fa';

import { AccountSwitcher } from '@/components/global/account-switcher';
import { Avatar } from '@/components/global/avatar';
import { CustomizeSidebarDialog } from '@/components/global/customize-sidebar';
import { Private } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu
} from '@/components/ui/sidebar';
import { useInboxCounts } from '@/hooks/use-inbox-counts';
import { useProfile } from '@/hooks/use-profile';
import { useSetting } from '@/hooks/use-setting';
import { useSidebarPeek } from '@/hooks/use-sidebar-peek';
import { useIssueInstances } from '@/lib/issues-queries/core';
import { useOpenTodoCount } from '@/lib/personal-queries';
import { isMac } from '@/lib/platform';
import { sortPages } from '@/lib/sidebar-items';

import { COPY } from '@/constants';

import { SidebarTopRowMac } from './title-bar-mac';

import { SidebarItem } from './sidebar-item';
import { LocalRepos } from './local-repos';
import { SyncStatus } from './sidebar-sync-status';
import { ResizeHandle } from './sidebar-resize-handle';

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
