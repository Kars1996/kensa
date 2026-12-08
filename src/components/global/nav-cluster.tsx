import { useRouter } from '@tanstack/react-router';
import { FaChevronLeft, FaChevronRight, FaRegWindowMaximize, FaSearch } from 'react-icons/fa';

import { useSetting } from '@/hooks/use-setting';
import { useHistoryNav } from '@/lib/history-nav';
import { useShell } from '@/lib/shell-context';

import { COPY } from '@/constants';

import { IconButton } from './icon-button';

type Props = { showSearch?: boolean };

export function NavCluster({ showSearch = false }: Props) {
  const router = useRouter();
  const { canBack, canForward } = useHistoryNav();
  const { sidebarCollapsed, toggleSidebar, setCommandMenuOpen } = useShell();
  // With tabs, the search bar is only an icon, and it sits next to back and forward.
  const [tabs] = useSetting('tabs');
  const search = (
    <IconButton label={COPY.titleBar.search} onClick={() => setCommandMenuOpen(true)}>
      <FaSearch size={12} />
    </IconButton>
  );
  return (
    <>
      {showSearch && !tabs && search}
      <IconButton
        label={sidebarCollapsed ? COPY.sidebar.show : COPY.sidebar.hide}
        active={sidebarCollapsed}
        onClick={toggleSidebar}
      >
        <FaRegWindowMaximize size={12} />
      </IconButton>
      <IconButton
        label={COPY.titleBar.back}
        disabled={!canBack}
        onClick={() => router.history.back()}
      >
        <FaChevronLeft size={11} />
      </IconButton>
      <IconButton
        label={COPY.titleBar.forward}
        disabled={!canForward}
        onClick={() => router.history.forward()}
      >
        <FaChevronRight size={11} />
      </IconButton>
      {tabs && search}
    </>
  );
}
