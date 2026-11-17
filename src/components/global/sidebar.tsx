import { Link } from '@tanstack/react-router';
import { motion } from 'motion/react';
import type { IconType } from 'react-icons';
import { FaCog, FaInbox } from 'react-icons/fa';

import { isMac } from '@/lib/platform';
import { useShell } from '@/lib/shell-context';

import { COPY, SIDEBAR_WIDTH } from '@/constants';

import { SidebarTopRowMac } from './title-bar-mac';

type ItemProps = { to: '/inbox' | '/settings'; icon: IconType; label: string };

function SidebarItem({ to, icon: Icon, label }: ItemProps) {
  return (
    <Link
      to={to}
      className='flex h-8 w-full items-center gap-2.5 overflow-hidden rounded-lg px-2.5 text-[13px] whitespace-nowrap text-foreground-muted transition-colors hover:bg-[#181817] hover:text-foreground'
      activeProps={{ className: 'bg-[#222220] font-medium text-foreground' }}
    >
      <Icon size={14} />
      <span>{label}</span>
    </Link>
  );
}

// todo: resizeable
export function Sidebar() {
  const { sidebarCollapsed } = useShell();
  return (
    <motion.div
      className='shrink-0 overflow-hidden'
      initial={false}
      animate={{ width: sidebarCollapsed ? 0 : SIDEBAR_WIDTH, opacity: sidebarCollapsed ? 0 : 1 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      <nav
        aria-label={COPY.sidebar.label}
        className='flex h-full flex-col gap-0.5 p-2'
        style={{ width: SIDEBAR_WIDTH }}
      >
        {isMac && <SidebarTopRowMac />}
        {isMac && <div className='h-1.5' />}
        <SidebarItem to='/inbox' icon={FaInbox} label={COPY.sidebar.reviewRequests} />
        <SidebarItem to='/settings' icon={FaCog} label={COPY.sidebar.settings} />
        <div className='mt-auto flex h-8 items-center gap-2 rounded-lg bg-[#141413] px-2.5 text-xs text-foreground-muted ring-1 ring-white/5'>
          <span className='size-1.5 rounded-full bg-foreground-subtle' />
          {COPY.sidebar.notSynced}
        </div>
      </nav>
    </motion.div>
  );
}
