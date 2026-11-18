import { useEffect, useState } from 'react';

import { useSetting } from '@/hooks/use-setting';

/** The theme that is on screen: the choice, or the system's when the choice is `system`. */
export function useResolvedTheme(): 'dark' | 'light' {
  const [theme] = useSetting('theme');
  const [systemLight, setSystemLight] = useState(
    () => window.matchMedia('(prefers-color-scheme: light)').matches
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setSystemLight(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  if (theme === 'system') return systemLight ? 'light' : 'dark';
  return theme;
}

/** Put the saved theme on the page, and keep a copy where the first paint can read it. */
export function useApplyTheme() {
  const [theme] = useSetting('theme');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('kensa-theme', theme);
    } catch {
      /* the next start falls back to the system theme */
    }
  }, [theme]);
}
