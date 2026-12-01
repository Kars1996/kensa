import { useEffect, useRef } from 'react';

import { useQuery } from '@tanstack/react-query';

import { hostOf } from '@/lib/hosts';
import { commands } from '@/lib/ipc';
import { instancesQuery } from '@/lib/queries';

/**
 * Read each GitHub account's repository list in the background, once per start and whenever an
 * account is added. Someone in hundreds of repositories then finds the clone dialog already full.
 * The core keeps the saved list for good and uses it as it is. It is updated here in the background
 * once an hour, which is cheap because GitHub answers unchanged pages with a bare 304.
 */
export function useWarmRepos() {
  const { data: instances = [] } = useQuery(instancesQuery);
  const warmed = useRef(new Set<number>());
  useEffect(() => {
    for (const instance of instances) {
      if (!hostOf(instance).repoOwners || warmed.current.has(instance.id)) continue;
      warmed.current.add(instance.id);
      void commands
        .warmRemoteRepos(instance.id)
        .then(() => commands.refreshRemoteRepos(instance.id))
        .catch(() => warmed.current.delete(instance.id));
    }
  }, [instances]);
  useEffect(() => {
    const timer = setInterval(
      () => {
        for (const instance of instances) {
          if (hostOf(instance).repoOwners)
            void commands.refreshRemoteRepos(instance.id).catch(() => {});
        }
      },
      60 * 60 * 1000
    );
    return () => clearInterval(timer);
  }, [instances]);
}
