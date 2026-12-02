import { useCallback } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import type { PersonalItem } from '@/lib/bindings.gen';
import { localReposQuery } from '@/lib/queries';

/**
 * Open the place an item was written on: its request, its issue, or the repo of its branch. A
 * place that cannot be opened here (a branch whose repo was removed) gives `false` from `canJump`.
 */
export function usePersonalJump() {
  const navigate = useNavigate();
  const { data: repos = [] } = useQuery(localReposQuery);
  const canJump = useCallback(
    (item: PersonalItem) => {
      if (item.scopeKind === 'branch') return repos.some((repo) => repo.id === item.repoId);
      return item.scopeKind === 'request' || item.scopeKind === 'issue';
    },
    [repos]
  );
  const jump = useCallback(
    (item: PersonalItem) => {
      const parts = item.scopeKey.split(':');
      if (item.scopeKind === 'request') {
        void navigate({
          to: '/mr/$instance/$project/$iid',
          params: { instance: parts[0], project: parts[1], iid: parts[2] }
        });
      } else if (item.scopeKind === 'issue') {
        void navigate({
          to: '/issues/$instance/$id',
          params: { instance: parts[0], id: parts[1] }
        });
      } else if (item.scopeKind === 'branch' && item.repoId !== null) {
        void navigate({ to: '/local/$repo/changes', params: { repo: String(item.repoId) } });
      } else {
        void navigate({ to: '/todos' });
      }
    },
    [navigate]
  );
  return { jump, canJump };
}
