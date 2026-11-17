import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

type ShellState = {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  commandMenuOpen: boolean;
  setCommandMenuOpen: (open: boolean) => void;
};

const ShellContext = createContext<ShellState | null>(null);

export function ShellProvider({ children }: { children: ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [commandMenuOpen, setCommandMenuOpen] = useState(false);
  const toggleSidebar = useCallback(() => setSidebarCollapsed((value) => !value), []);
  const value = useMemo(
    () => ({ sidebarCollapsed, toggleSidebar, commandMenuOpen, setCommandMenuOpen }),
    [sidebarCollapsed, toggleSidebar, commandMenuOpen]
  );
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell() {
  const context = useContext(ShellContext);
  if (!context) throw new Error('useShell must be used inside ShellProvider');
  return context;
}
