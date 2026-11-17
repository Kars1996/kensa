import {
  createContext,
  type Context,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode
} from 'react';

import { useAddLocalRepo } from '@/hooks/use-add-local-repo';
import { useSetting } from '@/hooks/use-setting';
import { clampSidebarWidth } from '@/lib/sidebar-width';

export type ErrorDialogState = { title: string; message: string };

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
  addLocalRepo: () => void;
  errorDialog: ErrorDialogState | null;
  showError: (title: string, message: string) => void;
  clearError: () => void;
};

/** Functions that never change identity. A component that only calls them never re-renders. */
type ShellActions = Pick<
  ShellState,
  | 'setSidebarCollapsed'
  | 'toggleSidebar'
  | 'setSidebarWidth'
  | 'setSidebarDragging'
  | 'toggleDevToolbar'
  | 'setCommandMenuOpen'
  | 'addLocalRepo'
  | 'showError'
  | 'clearError'
>;

// Keep one context object for the whole page session. In dev, hot reload can run this file again.
// A fresh context would then no longer match the provider that is already mounted, and every
// `useShell` call would throw.
const store = globalThis as typeof globalThis & {
  __KENSA_SHELL_CONTEXT__?: Context<ShellState | null>;
  __KENSA_SHELL_ACTIONS__?: Context<ShellActions | null>;
};
const ShellContext = (store.__KENSA_SHELL_CONTEXT__ ??= createContext<ShellState | null>(null));
const ShellActionsContext = (store.__KENSA_SHELL_ACTIONS__ ??= createContext<ShellActions | null>(
  null
));

export function ShellProvider({ children }: { children: ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [savedWidth, saveWidth] = useSetting('sidebarWidth');
  const [sidebarWidth, setWidthState] = useState(() => clampSidebarWidth(savedWidth));
  const [errorDialog, setErrorDialog] = useState<ErrorDialogState | null>(null);
  const showError = useCallback(
    (title: string, message: string) => setErrorDialog({ title, message }),
    []
  );
  const clearError = useCallback(() => setErrorDialog(null), []);
  const { addLocalRepo } = useAddLocalRepo(showError);
  const [sidebarDragging, setSidebarDragging] = useState(false);
  const [devToolbarVisible, setDevToolbarVisible] = useState(true);
  const [commandMenuOpen, setCommandMenuOpen] = useState(false);
  const toggleDevToolbar = useCallback(() => setDevToolbarVisible((value) => !value), []);
  const toggleSidebar = useCallback(() => setSidebarCollapsed((value) => !value), []);
  const setSidebarWidth = useCallback(
    (width: number, persist = true) => {
      const next = clampSidebarWidth(width);
      setWidthState(next);
      if (persist) saveWidth(next);
    },
    [saveWidth]
  );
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
      setCommandMenuOpen,
      addLocalRepo,
      errorDialog,
      showError,
      clearError
    }),
    [
      sidebarCollapsed,
      toggleSidebar,
      sidebarWidth,
      setSidebarWidth,
      sidebarDragging,
      devToolbarVisible,
      toggleDevToolbar,
      commandMenuOpen,
      addLocalRepo,
      errorDialog,
      showError,
      clearError
    ]
  );
  const actions = useMemo<ShellActions>(
    () => ({
      setSidebarCollapsed,
      toggleSidebar,
      setSidebarWidth,
      setSidebarDragging,
      toggleDevToolbar,
      setCommandMenuOpen,
      addLocalRepo,
      showError,
      clearError
    }),
    [toggleSidebar, setSidebarWidth, toggleDevToolbar, addLocalRepo, showError, clearError]
  );
  return (
    <ShellActionsContext.Provider value={actions}>
      <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
    </ShellActionsContext.Provider>
  );
}

export function useShell() {
  const context = useContext(ShellContext);
  if (!context) throw new Error('useShell must be used inside ShellProvider');
  return context;
}

/** The shell's functions only. Prefer this to `useShell` when you read no state. */
export function useShellActions() {
  const context = useContext(ShellActionsContext);
  if (!context) throw new Error('useShellActions must be used inside ShellProvider');
  return context;
}
