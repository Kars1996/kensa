import { useMediaQuery } from '@/hooks/use-media-query';
import { useSetting } from '@/hooks/use-setting';
import { resolveReducedMotion } from '@/lib/display';

/** Whether motion should be cut down: the Reduce motion setting, or the system when it says system. */
export function useReduceMotion(): boolean {
  const [mode] = useSetting('reduceMotion');
  const system = useMediaQuery('(prefers-reduced-motion: reduce)');
  return resolveReducedMotion(mode, system);
}
