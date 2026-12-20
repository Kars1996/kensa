import { useCallback } from 'react';

import { useQueryClient, type QueryClient } from '@tanstack/react-query';

import { useSetting } from '@/hooks/use-setting';
import { recordPick, type Learned } from '@/lib/command-rank';
import { read, write } from '@/lib/notify';
import { pushRecent } from '@/lib/recent';

const NONE: Learned = {};
const NO_RECENTS: string[] = [];

/** Forget everything the command menu learned. */
export function resetCommandLearning(queryClient: QueryClient) {
  write(queryClient, 'commandLearned', {});
  write(queryClient, 'commandRecents', []);
}

/**
 * What the command menu learned from picks, and a way to add a pick. With learning off nothing is
 * recorded and nothing is used, so the menu ranks by the search alone.
 */
export function useCommandLearning() {
  const queryClient = useQueryClient();
  const [enabled] = useSetting('commandLearning');
  const [learned] = useSetting('commandLearned');
  const [recents] = useSetting('commandRecents');
  const record = useCallback(
    (id: string, prefix: string) => {
      if (!read(queryClient, 'commandLearning')) return;
      write(
        queryClient,
        'commandLearned',
        recordPick(read(queryClient, 'commandLearned'), id, prefix, Date.now())
      );
      write(queryClient, 'commandRecents', pushRecent(read(queryClient, 'commandRecents'), id));
    },
    [queryClient]
  );
  return {
    enabled,
    learned: enabled ? learned : NONE,
    recents: enabled ? recents : NO_RECENTS,
    record,
    reset: () => resetCommandLearning(queryClient)
  };
}
