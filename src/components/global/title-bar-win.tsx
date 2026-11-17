import { FaSearch } from 'react-icons/fa';

import { modKey } from '@/lib/platform';
import { useShell } from '@/lib/shell-context';

import { COPY, WIN_TITLE_BAR_HEIGHT } from '@/constants';

import { NavCluster } from './nav-cluster';
import { WindowControlsWin } from './window-controls-win';

export function TitleBarWin() {
  const { setCommandMenuOpen } = useShell();
  return (
    <header
      data-tauri-drag-region
      className='flex shrink-0 items-center gap-1.5 pl-3'
      style={{ height: WIN_TITLE_BAR_HEIGHT }}
    >
      <span className='grid size-4 place-items-center rounded bg-secondary ring-1 ring-white/10'>
        <svg width='9' height='9' viewBox='0 0 16 16' aria-hidden='true'>
          <path
            d='M3 5h5M5.5 2.5v5M8 11h5'
            stroke='#F2F1EE'
            strokeWidth='1.6'
            strokeLinecap='round'
          />
        </svg>
      </span>
      <span className='w-1.5' />
      <NavCluster />
      <div data-tauri-drag-region className='mx-1 h-full flex-1' />
      <button
        type='button'
        onClick={() => setCommandMenuOpen(true)}
        className='flex h-7 w-[440px] shrink items-center gap-2 rounded-lg bg-inset px-2.5 text-[13px] text-foreground-subtle ring-1 ring-white/8'
      >
        <FaSearch size={12} />
        <span className='flex-1 text-left'>{COPY.titleBar.searchPlaceholder}</span>
        <kbd className='rounded bg-[#2a2a28] px-1.5 text-[11px] text-foreground-muted'>
          {modKey} K
        </kbd>
      </button>
      <div data-tauri-drag-region className='mx-1 h-full flex-1' />
      <WindowControlsWin />
    </header>
  );
}
