import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import {
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_WIDTH,
  SIDEBAR_WIDTH_STORAGE_KEY
} from '@/constants';

type ShellState = {
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  sidebarWidth: number;
  setSidebarWidth: (width: number, persist?: boolean) => void;
  sidebarDragging: boolean;
  setSidebarDragging: (dragging: boolean) => void;
  devToolbarVisible: boolean;
  toggleDevToolbar: () => void;
  commandMenuOpen: boolean;
  setCommandMenuOpen: (open: boolean) => void;
};

const ShellContext = createContext<ShellState | null>(null);

export function clampSidebarWidth(width: number) {
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(width)));
}

function readStoredWidth() {
  try {
    const stored = Number(localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY));
    return Number.isFinite(stored) && stored > 0 ? clampSidebarWidth(stored) : SIDEBAR_WIDTH;
  } catch {
    return SIDEBAR_WIDTH;
  }
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarWidth, setWidthState] = useState(readStoredWidth);
  const [sidebarDragging, setSidebarDragging] = useState(false);
  const [devToolbarVisible, setDevToolbarVisible] = useState(true);
  const [commandMenuOpen, setCommandMenuOpen] = useState(false);
  const toggleDevToolbar = useCallback(() => setDevToolbarVisible((value) => !value), []);
  const toggleSidebar = useCallback(() => setSidebarCollapsed((value) => !value), []);
  const setSidebarWidth = useCallback((width: number, persist = true) => {
    const next = clampSidebarWidth(width);
    setWidthState(next);
    if (!persist) return;
    try {
      localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(next));
    } catch {
      // Storage can be blocked. The width then lasts for this session only.
    }
  }, []);
  const value = useMemo(
    () => ({
      sidebarCollapsed,
      setSidebarCollapsed,
      toggleSidebar,
      sidebarWidth,
      setSidebarWidth,
      sidebarDragging,
      setSidebarDragging,
      devToolbarVisible,
      toggleDevToolbar,
      commandMenuOpen,
      setCommandMenuOpen
    }),
    [
      sidebarCollapsed,
      toggleSidebar,
      sidebarWidth,
      setSidebarWidth,
      sidebarDragging,
      devToolbarVisible,
      toggleDevToolbar,
      commandMenuOpen
    ]
  );
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell() {
  const context = useContext(ShellContext);
  if (!context) throw new Error('useShell must be used inside ShellProvider');
  return context;
}
