import { useCallback } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { open as pickFolder } from '@tauri-apps/plugin-dialog';

import { useSetting } from '@/hooks/use-setting';
import type { ConflictStatus, Side, Strategy } from '@/lib/bindings.gen';
import { commands } from '@/lib/ipc';
import { instancesQuery, localReposQuery, mergeRequestQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';

type Request = {
  instanceId: number;
  projectId: number;
  iid: number;
  projectPath: string;
  sourceBranch: string;
  targetBranch: string;
};

/** The clone of a request's project: found by its remote, or the folder the user pointed Kensa at. */
export function useConflictRepo(instanceId: number, projectPath: string) {
  const { data: instances = [] } = useQuery(instancesQuery);
  const { data: repos = [] } = useQuery(localReposQuery);
  const [links, setLinks] = useSetting('projectRepoLinks');
  const queryClient = useQueryClient();
  const instance = instances.find((item) => item.id === instanceId);
  let host = '';
  try {
    host = instance ? new URL(instance.baseUrl).host : '';
  } catch {
    host = '';
  }
  const found = useQuery({
    queryKey: ['local-match', host, projectPath],
    queryFn: () => commands.matchLocalRepo(host, projectPath),
    enabled: host !== '' && projectPath !== '',
    staleTime: 60_000
  });
  const linked = repos.find((repo) => repo.id === links[`${instanceId}:${projectPath}`]) ?? null;
  const repo = found.data ?? linked;

  /** Ask for a folder and remember it as the clone of this project. */
  const locate = useMutation({
    mutationFn: async () => {
      const folder = await pickFolder({ directory: true });
      return folder ? commands.addLocalRepo(folder) : null;
    },
    onSuccess: async (added) => {
      if (!added) return;
      setLinks({ ...links, [`${instanceId}:${projectPath}`]: added.id });
      await queryClient.invalidateQueries({ queryKey: queryKeys.localRepos });
    }
  });
  return {
    repo,
    pending: found.isPending && host !== '',
    locate,
    refresh: () => queryClient.invalidateQueries({ queryKey: queryKeys.localRepos })
  };
}

export type SessionKey = readonly ['conflicts', number, string, string, Strategy, boolean];

/**
 * The conflict session of a request. The first read fetches both branches and starts the merge,
 * and a later read finds the same worktree. Every change returns the new status, which goes
 * straight into the cache.
 */
export function useConflictSession(repoId: number | null, request: Request, enabled: boolean) {
  const queryClient = useQueryClient();
  const [strategy, setStrategy] = useSetting('conflictStrategy');
  const [diff3] = useSetting('conflictDiff3');
  const key: SessionKey = [
    'conflicts',
    repoId ?? 0,
    request.sourceBranch,
    request.targetBranch,
    strategy,
    diff3
  ];
  const query = useQuery({
    queryKey: key,
    queryFn: () =>
      commands.prepareConflicts(
        repoId ?? 0,
        request.sourceBranch,
        request.targetBranch,
        strategy,
        diff3,
        false
      ),
    enabled: enabled && repoId !== null,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false
  });
  const session = query.data?.session.id ?? null;
  const put = useCallback(
    (status: ConflictStatus) => queryClient.setQueryData(key, status),
    // The key is rebuilt each render from the same values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryClient, repoId, request.sourceBranch, request.targetBranch, strategy, diff3]
  );
  const invalidateRequest = useCallback(() => {
    const { instanceId, projectId, iid } = request;
    void queryClient.invalidateQueries({
      queryKey: mergeRequestQuery(instanceId, projectId, iid).queryKey
    });
  }, [queryClient, request]);

  const choose = useMutation({
    mutationFn: ({ path, side }: { path: string; side: Side }) =>
      commands.chooseConflictSide(session ?? '', path, side),
    onSuccess: put
  });
  const chooseAll = useMutation({
    mutationFn: (side: Side) => commands.resolveAllConflicts(session ?? '', side),
    onSuccess: put
  });
  const save = useMutation({
    mutationFn: ({ path, text, crlf }: { path: string; text: string; crlf: boolean }) =>
      commands.saveConflictResolution(session ?? '', path, text, crlf),
    onSuccess: put
  });
  const reopen = useMutation({
    mutationFn: (path: string) => commands.reopenConflictFile(session ?? '', path),
    onSuccess: put
  });
  const refresh = useCallback(async () => {
    if (!session) return;
    put(await commands.conflictStatus(session));
  }, [session, put]);
  /** Start again: new fetch, new worktree. `next` can change the strategy. */
  const restart = useMutation({
    mutationFn: (next?: Strategy) =>
      commands.prepareConflicts(
        repoId ?? 0,
        request.sourceBranch,
        request.targetBranch,
        next ?? strategy,
        diff3,
        true
      ),
    onSuccess: (status, next) => {
      if (next && next !== strategy) {
        setStrategy(next);
        queryClient.setQueryData(
          ['conflicts', repoId ?? 0, request.sourceBranch, request.targetBranch, next, diff3],
          status
        );
      } else {
        put(status);
      }
    }
  });
  const abort = useMutation({
    mutationFn: () => commands.abortConflicts(session ?? ''),
    onSuccess: () => queryClient.removeQueries({ queryKey: key })
  });
  return {
    query,
    status: query.data ?? null,
    strategy,
    choose,
    chooseAll,
    save,
    reopen,
    refresh,
    restart,
    abort,
    invalidateRequest,
    put,
    key
  };
}
