import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';

import { useHotkeys } from 'react-hotkeys-hook';

import { useSetting } from '@/hooks/use-setting';
import { useShortcuts } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';
import { DEFAULT_PRIVACY_SCOPE, type PrivacyMode, type PrivateKind } from '@/constants/settings';

type PrivacyState = { mode: PrivacyMode; scope: Record<PrivateKind, boolean> };

// Without a provider, nothing is covered. Tests and stand-alone windows then show everything.
const PrivacyContext = createContext<PrivacyState>({ mode: 'off', scope: DEFAULT_PRIVACY_SCOPE });

/** What stands in for a hidden detail. It has a fixed length, so it does not reveal the length. */
export function hiddenText(kind: PrivateKind) {
  if (kind === 'email') return '••••@••••';
  if (kind === 'body') return COPY.privacy.hidden;
  return COPY.privacy.hiddenText;
}

/**
 * One provider for the whole window. It reads the three saved settings once and tells the root
 * element the mode. The blur itself is a CSS class, so a change repaints and does not rebuild trees.
 */
export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [mode] = useSetting('privacyMode');
  const [scope] = useSetting('privacyScope');
  const [blurOnBlur] = useSetting('privacyBlurOnBlur');
  const value = useMemo(
    () => ({ mode, scope: { ...DEFAULT_PRIVACY_SCOPE, ...scope } }),
    [mode, scope]
  );

  useEffect(() => {
    const root = document.documentElement;
    if (mode === 'off') delete root.dataset.privacy;
    else root.dataset.privacy = mode;
    return () => {
      delete root.dataset.privacy;
    };
  }, [mode]);

  // Cover the window when another one is in front, for example a screen sharing tool.
  useEffect(() => {
    const root = document.documentElement;
    if (mode === 'off' || !blurOnBlur) return;
    const away = () => {
      root.dataset.privacyAway = '';
    };
    const back = () => {
      delete root.dataset.privacyAway;
    };
    window.addEventListener('blur', away);
    window.addEventListener('focus', back);
    if (!document.hasFocus()) away();
    return () => {
      window.removeEventListener('blur', away);
      window.removeEventListener('focus', back);
      delete root.dataset.privacyAway;
    };
  }, [mode, blurOnBlur]);

  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}

/** How one kind of detail shows right now: as it is, blurred, or hidden. */
export function usePrivate(kind: PrivateKind): PrivacyMode {
  const { mode, scope } = useContext(PrivacyContext);
  return mode !== 'off' && scope[kind] ? mode : 'off';
}

/** For text that is not drawn by a component, such as a tooltip or a label. Hidden gives the stand-in. */
export function usePrivateText() {
  const { mode, scope } = useContext(PrivacyContext);
  return (kind: PrivateKind, text: string) =>
    mode === 'hide' && scope[kind] ? hiddenText(kind) : text;
}

type Props = {
  kind: PrivateKind;
  children: ReactNode;
  className?: string;
  /** Use for block content such as a description. The wrapper then fills the line. */
  block?: boolean;
};

/**
 * Wrap a private detail. Off shows it as it is. Blur blurs it until the pointer or the keyboard
 * focus is on it. Hide draws a stand-in and leaves the real text out of the page, so it cannot be
 * selected or copied.
 */
export function Private({ kind, children, className, block }: Props) {
  const mode = usePrivate(kind);
  if (mode === 'off') return <>{children}</>;
  if (mode === 'hide') {
    return (
      <span aria-hidden className={cn('kensa-private-hidden', block && 'block', className)}>
        {hiddenText(kind)}
      </span>
    );
  }
  return (
    <span data-private={kind} className={cn('kensa-private', block && 'block', className)}>
      {children}
    </span>
  );
}

/** Turn privacy on as blur, or off. Hide is chosen on the Privacy page. */
export function usePrivacyShortcut() {
  const [mode, setMode] = useSetting('privacyMode');
  const { keys } = useShortcuts();
  useHotkeys(keys('privacyToggle'), () => setMode(mode === 'off' ? 'blur' : 'off'), {
    preventDefault: true,
    enableOnFormTags: true
  });
}

/** The small pill that says why details are covered. Click it to turn privacy off. */
export function PrivacyIndicator({ className }: { className?: string }) {
  const [mode, setMode] = useSetting('privacyMode');
  if (mode === 'off') return null;
  return (
    <button
      type='button'
      onClick={() => setMode('off')}
      data-tip={COPY.privacy.indicatorTip(COPY.privacy.modes[mode])}
      className={cn(
        'fixed z-50 flex h-5 items-center gap-1.5 rounded-full bg-secondary px-2 text-[11px] font-medium text-foreground-muted ring-1 ring-line-strong transition-colors hover:text-foreground',
        className
      )}
    >
      <span className='size-1.5 rounded-full bg-info' />
      {COPY.privacy.indicator}
    </button>
  );
}
