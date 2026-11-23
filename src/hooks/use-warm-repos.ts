import { useEffect, useRef } from 'react';

import { useQuery } from '@tanstack/react-query';

import { commands } from '@/lib/ipc';
import { instancesQuery } from '@/lib/queries';

/**
 * Read each GitHub account's repository list in the background, once per start and whenever an
 * account is added. Someone in hundreds of repositories then finds the clone dialog already full.
 * The core keeps the list for an hour and re-reads it cheaply after that.
 */
export function useWarmRepos() {
  const { data: instances = [] } = useQuery(instancesQuery);
  const warmed = useRef(new Set<number>());
  useEffect(() => {
    for (const instance of instances) {
      if (instance.kind !== 'github' || warmed.current.has(instance.id)) continue;
      warmed.current.add(instance.id);
      void commands.warmRemoteRepos(instance.id).catch(() => warmed.current.delete(instance.id));
    }
  }, [instances]);
}
