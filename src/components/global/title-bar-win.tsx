import { FaSearch } from 'react-icons/fa';

import appIcon from '@/assets/brand/app-icon.png';
import { TabStrip } from '@/components/global/tab-strip';
import { useSetting } from '@/hooks/use-setting';
import { modKey } from '@/lib/platform';
import { useShell } from '@/lib/shell-context';

import { COPY, WIN_TITLE_BAR_HEIGHT } from '@/constants';

import { NavCluster } from './nav-cluster';
import { WindowControlsWin } from './window-controls-win';

export function TitleBarWin() {
  const { setCommandMenuOpen, sidebarCollapsed, sidebarWidth } = useShell();
  const [tabs] = useSetting('tabs');
  return (
    <header
      data-tauri-drag-region
      className='flex shrink-0 items-center gap-1.5 pl-3'
      style={{ height: WIN_TITLE_BAR_HEIGHT }}
    >
      {/* With the sidebar open, this block is as wide as the sidebar, so the tabs start at its edge. */}
      <div
        data-tauri-drag-region
        className='flex shrink-0 items-center gap-1.5'
        style={tabs && !sidebarCollapsed ? { width: Math.max(sidebarWidth - 12, 0) } : undefined}
      >
        <img src={appIcon} alt='' draggable={false} className='size-[18px] rounded-[5px]' />
        <span className='w-1.5' />
        <NavCluster />
        <div data-tauri-drag-region className='h-full flex-1' />
      </div>
      {tabs ? (
        <>
          <TabStrip />
          <div data-tauri-drag-region className='mx-1 h-full w-4 shrink-0' />
        </>
      ) : (
        <>
          <div data-tauri-drag-region className='mx-1 h-full flex-1' />
          <button
            type='button'
            onClick={() => setCommandMenuOpen(true)}
            className='flex h-7 w-[440px] shrink items-center gap-2 rounded-lg bg-inset px-2.5 text-[13px] text-foreground-subtle ring-1 ring-line'
          >
            <FaSearch size={12} />
            <span className='flex-1 text-left'>{COPY.titleBar.searchPlaceholder}</span>
            <kbd className='kbd-chip'>{modKey} K</kbd>
          </button>
          <div data-tauri-drag-region className='mx-1 h-full flex-1' />
        </>
      )}
      <WindowControlsWin />
    </header>
  );
}
