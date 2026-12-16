import { useQuery } from '@tanstack/react-query';

import { commands } from '@/lib/ipc';
import { FIXTURE_INSTANCE_ID } from '@/lib/issues-fixtures/data';
import { type RepoWorkItemTarget } from '@/lib/issues-queries/commits';
import { useIssueFixtures } from '@/lib/issues-queries/core';
import { queryKeys } from '@/lib/query-keys';

/**
 * The connected Azure DevOps organisation a local repo's `origin` points at, with the project and
 * repo in it. It is `null` for any other host, so a screen shows work items only where they exist.
 * Sample mode gives a made-up target.
 */
export function useRepoWorkItems(repoId: number): RepoWorkItemTarget | null {
  const fixtures = useIssueFixtures();
  const { data } = useQuery({
    queryKey: queryKeys.repoWorkItems(repoId),
    queryFn: () => commands.getRepoWorkItems(repoId),
    staleTime: 5 * 60_000
  });
  if (data?.instanceId) return data;
  return fixtures ? { instanceId: FIXTURE_INSTANCE_ID, project: 'Shop', repo: 'web' } : null;
}
