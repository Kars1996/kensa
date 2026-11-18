import { useEffect } from 'react';

import { useSetting } from '@/hooks/use-setting';
import { commands } from '@/lib/ipc';

/** Keep the taskbar or dock sign in step with how many requests wait to be looked at. */
export function useAttention() {
  const [unread] = useSetting('unread');
  const count = unread.length;
  useEffect(() => {
    void commands.setAttention(count > 0, count).catch(() => undefined);
  }, [count]);
  return count;
}
