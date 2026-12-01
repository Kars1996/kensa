import { getCurrentWindow } from '@tauri-apps/api/window';

import appIcon from '@/assets/brand/app-icon.png';
import { isMac } from '@/lib/platform';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

function Button({
  label,
  path,
  danger,
  disabled,
  onClick
}: {
  label: string;
  path: string;
  danger?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type='button'
      aria-label={label}
      aria-disabled={disabled}
      disabled={disabled}
      data-tip={disabled ? COPY.onboarding.cannotMaximise : undefined}
      onClick={onClick}
      className={cn(
        'grid h-full w-[46px] place-items-center text-foreground-muted transition-colors',
        disabled
          ? 'cursor-not-allowed opacity-30'
          : danger
            ? 'hover:bg-[#c42b1c] hover:text-white'
            : 'hover:bg-surface-3 hover:text-foreground'
      )}
    >
      <svg width='16' height='16' viewBox='0 0 16 16' fill='none' stroke='currentColor'>
        <path d={path} strokeWidth='1' />
      </svg>
    </button>
  );
}

/**
 * The window's controls for first run, laid over the top of the panel instead of in a bar above
 * it. Minimise and close work. Maximise is there but off, because the window is a fixed size
 * while onboarding is up.
 */
export function OnboardingControls() {
  return (
    <>
      <div data-tauri-drag-region className='absolute inset-x-0 top-0 z-20 h-10' />
      {!isMac && (
        <>
          <img
            src={appIcon}
            alt=''
            draggable={false}
            className='pointer-events-none absolute top-[11px] left-3.5 z-30 size-[18px] rounded-[5px]'
          />
          <div className='absolute top-0 right-0 z-30 flex h-10 overflow-hidden rounded-tr-[14px]'>
            <Button
              label={COPY.titleBar.minimise}
              path='M5 8h6'
              onClick={() => void getCurrentWindow().minimize()}
            />
            <Button label={COPY.titleBar.maximise} path='M5.5 5.5h5v5h-5z' disabled />
            <Button
              label={COPY.titleBar.close}
              path='m5 5 6 6m0-6-6 6'
              danger
              onClick={() => void getCurrentWindow().close()}
            />
          </div>
        </>
      )}
    </>
  );
}
