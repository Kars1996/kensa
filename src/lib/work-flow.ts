import type { QueryClient } from '@tanstack/react-query';

import { commands, type LocalRepo } from '@/lib/ipc';
import { read } from '@/lib/notify';
import { instancesQuery, localReposQuery } from '@/lib/queries';
import { hostOfBase, type WorkTarget } from '@/lib/work-flow-model';

export type FoundRepos = {
  /** Clones that fit the target. A request has at most one. An issue may have several. */
  repos: LocalRepo[];
  /** Where to clone from, when the target names a project. */
  cloneProject: { instanceId: number; projectPath: string } | null;
};

/**
 * The local clones for a target. A request finds its clone by the address of `origin`, then by the
 * folder the user pointed at in Settings. An issue lives in a project, so every clone whose
 * `origin` is a repository of that project is a candidate.
 */
export async function findRepos(queryClient: QueryClient, target: WorkTarget): Promise<FoundRepos> {
  const instances = await queryClient.fetchQuery(instancesQuery);
  const instance = instances.find((item) => item.id === target.instanceId);
  if (target.kind === 'request') {
    const host = instance ? hostOfBase(instance.baseUrl) : '';
    const auto = host ? await commands.matchLocalRepo(host, target.projectPath) : null;
    const cloneProject = { instanceId: target.instanceId, projectPath: target.projectPath };
    if (auto) return { repos: [auto], cloneProject };
    const repos = await queryClient.fetchQuery({ ...localReposQuery, staleTime: 0 });
    const links = read(queryClient, 'projectRepoLinks');
    const linked = repos.find(
      (repo) => repo.id === links[`${target.instanceId}:${target.projectPath}`]
    );
    return { repos: linked ? [linked] : [], cloneProject };
  }
  const repos = await queryClient.fetchQuery({ ...localReposQuery, staleTime: 0 });
  const found: LocalRepo[] = [];
  for (const repo of repos) {
    const place = await commands.getRepoWorkItems(repo.id).catch(() => null);
    if (
      place &&
      place.instanceId === target.instanceId &&
      place.project.toLowerCase() === target.project.toLowerCase()
    ) {
      found.push(repo);
    }
  }
  return { repos: found, cloneProject: null };
}
