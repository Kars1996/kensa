import { useEffect, useState } from 'react';

import { useSetting } from '@/hooks/use-setting';
import { resolveReducedMotion } from '@/lib/display';

const QUERY = '(prefers-reduced-motion: reduce)';

/** Whether motion should be cut down: the Reduce motion setting, or the system when it says system. */
export function useReduceMotion(): boolean {
  const [mode] = useSetting('reduceMotion');
  const [system, setSystem] = useState(() => window.matchMedia(QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(QUERY);
    const onChange = () => setSystem(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return resolveReducedMotion(mode, system);
}
