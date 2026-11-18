import { getCurrentWindow } from '@tauri-apps/api/window';

import appIcon from '@/assets/brand/app-icon.png';
import { isMac } from '@/lib/platform';
import { cn } from '@/lib/utils';

import { COPY, WIN_TITLE_BAR_HEIGHT } from '@/constants';

function Button({
  label,
  path,
  danger,
  onClick
}: {
  label: string;
  path: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      aria-label={label}
      onClick={onClick}
      className={cn(
        'grid h-full w-[46px] place-items-center text-foreground-muted transition-colors',
        danger ? 'hover:bg-[#c42b1c] hover:text-white' : 'hover:bg-white/8 hover:text-foreground'
      )}
    >
      <svg width='16' height='16' viewBox='0 0 16 16' fill='none' stroke='currentColor'>
        <path d={path} strokeWidth='1' />
      </svg>
    </button>
  );
}

/**
 * The bar of first run: the logo, a place to drag, and on Windows only minimise and close. There
 * is no navigation and no search, and the window cannot be maximised while it is up.
 */
export function TitleBarOnboarding() {
  if (isMac) {
    // The system's own buttons sit at the left. This is only room to drag.
    return <header data-tauri-drag-region className='h-8 shrink-0' />;
  }
  return (
    <header
      data-tauri-drag-region
      className='flex shrink-0 items-center pl-3'
      style={{ height: WIN_TITLE_BAR_HEIGHT }}
    >
      <img src={appIcon} alt='' draggable={false} className='size-[18px] rounded-[5px]' />
      <div data-tauri-drag-region className='h-full flex-1' />
      <div className='flex h-full'>
        <Button
          label={COPY.titleBar.minimise}
          path='M5 8h6'
          onClick={() => void getCurrentWindow().minimize()}
        />
        {/* The slot where maximise would be stays empty, so the buttons keep their places. */}
        <span className='w-[46px]' aria-hidden />
        <Button
          label={COPY.titleBar.close}
          path='m5 5 6 6m0-6-6 6'
          danger
          onClick={() => void getCurrentWindow().close()}
        />
      </div>
    </header>
  );
}
