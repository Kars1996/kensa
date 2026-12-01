import { useCallback, useEffect, useState } from 'react';

import { getCurrentWindow } from '@tauri-apps/api/window';

import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const ICON = {
  // todo: use real icons lol
  minimise: 'M5 8h6',
  maximise: 'M5.5 5.5h5v5h-5z',
  restore: 'M6.5 5.5h4v4M5.5 6.5h4v4h-4z',
  close: 'm5 5 6 6m0-6-6 6'
} as const;

type ButtonProps = {
  label: string;
  path: string;
  danger?: boolean;
  hovered?: boolean;
  onClick?: () => void;
};

function ControlButton({ label, path, danger, hovered, onClick }: ButtonProps) {
  return (
    <button
      type='button'
      aria-label={label}
      onClick={onClick}
      className={cn(
        'grid h-full w-[46px] place-items-center text-foreground transition-colors',
        danger ? 'hover:bg-[#c42b1c] hover:text-white' : 'hover:bg-surface-3',
        hovered && 'bg-surface-3'
      )}
    >
      <svg width='16' height='16' viewBox='0 0 16 16' fill='none' stroke='currentColor'>
        <path d={path} strokeWidth='1' />
      </svg>
    </button>
  );
}

/**
 * Window controls for the frameless Windows window.
 * A native overlay from tauri-plugin-frame sits on top of the maximise button to show Snap
 * Layouts. It hides the button from the DOM, so hover comes from the overlay events.
 * The plugin script handles the click. Do not call toggleMaximize here: it would run twice.
 */
export function WindowControlsWin() {
  const [maximised, setMaximised] = useState(false);
  const [maximiseHovered, setMaximiseHovered] = useState(false);

  useEffect(() => {
    const appWindow = getCurrentWindow();
    let active = true;
    const unlisteners: Array<() => void> = [];
    const track = (promise: Promise<() => void>) => {
      void promise.then((fn) => (active ? unlisteners.push(fn) : fn()));
    };
    const sync = () => {
      void appWindow.isMaximized().then((value) => active && setMaximised(value));
    };
    sync();
    track(appWindow.onResized(sync));
    track(appWindow.listen('tauri-frame://snap/mouseenter', () => setMaximiseHovered(true)));
    track(appWindow.listen('tauri-frame://snap/mouseleave', () => setMaximiseHovered(false)));
    return () => {
      active = false;
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  const minimise = useCallback(() => void getCurrentWindow().minimize(), []);
  const close = useCallback(() => void getCurrentWindow().close(), []);

  return (
    <div className='flex h-full'>
      <ControlButton label={COPY.titleBar.minimise} path={ICON.minimise} onClick={minimise} />
      <ControlButton
        label={maximised ? COPY.titleBar.restore : COPY.titleBar.maximise}
        path={maximised ? ICON.restore : ICON.maximise}
        hovered={maximiseHovered}
      />
      <ControlButton label={COPY.titleBar.close} path={ICON.close} danger onClick={close} />
    </div>
  );
}
