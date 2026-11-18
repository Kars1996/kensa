import { useMutation, useQueryClient } from '@tanstack/react-query';
import { openUrl } from '@tauri-apps/plugin-opener';

import { commands, describeError } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

type CommitInput = { summary: string; description: string; coAuthors: string[] };
type DiscardInput = { tracked: string[]; untracked: string[] };

/** Git says this when a switch would overwrite uncommitted work. */
export function isDirtySwitchError(error: unknown) {
  const message = describeError(error).toLowerCase();
  return message.includes('would be overwritten') || message.includes('local changes');
}

/** Git actions for one local repo. Each one refreshes what it can change and shows failures in a dialog. */
export function useRepoActions(repoId: number) {
  const queryClient = useQueryClient();
  const { showError } = useShellActions();

  // Refresh only what an action can change. Commits and their files never change.
  const refreshChanges = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.overview(repoId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.graph(repoId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.changesPatch(repoId, true) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.changesPatch(repoId, false) })
    ]);
  const fail = (error: unknown) => showError(COPY.localRepo.actionFailed, describeError(error));
  const changesOptions = { onError: fail, onSettled: refreshChanges };
  const everythingSettled = refreshChanges;
  const everythingOptions = { onError: fail, onSettled: everythingSettled };

  const stage = useMutation({
    mutationFn: (paths: string[]) => commands.stageFiles(repoId, paths),
    ...changesOptions
  });
  const unstage = useMutation({
    mutationFn: (paths: string[]) => commands.unstageFiles(repoId, paths),
    ...changesOptions
  });
  const discard = useMutation({
    mutationFn: ({ tracked, untracked }: DiscardInput) =>
      commands.discardChanges(repoId, tracked, untracked),
    ...changesOptions
  });
  const ignore = useMutation({
    mutationFn: ({ patterns, untrack }: { patterns: string[]; untrack: string[] }) =>
      commands.ignorePaths(repoId, patterns, untrack),
    ...changesOptions
  });
  const commit = useMutation({
    mutationFn: ({ summary, description, coAuthors }: CommitInput) =>
      commands.commitChanges(repoId, summary, description, coAuthors),
    ...everythingOptions
  });
  // The caller handles a failed switch, because uncommitted work can offer a stash.
  const switchBranch = useMutation({
    mutationFn: (name: string) => commands.switchBranch(repoId, name),
    onSettled: everythingSettled
  });
  const stashAndSwitch = useMutation({
    mutationFn: async (name: string) => {
      await commands.stashChanges(repoId, COPY.localRepo.stash.message(name));
      await commands.switchBranch(repoId, name);
    },
    ...everythingOptions
  });
  const createBranch = useMutation({
    mutationFn: (name: string) => commands.createBranch(repoId, name),
    ...everythingOptions
  });
  const deleteBranch = useMutation({
    mutationFn: (name: string) => commands.deleteBranch(repoId, name),
    ...everythingOptions
  });
  const fetch = useMutation({
    mutationFn: () => commands.fetchRemote(repoId),
    ...everythingOptions
  });
  const pull = useMutation({
    mutationFn: () => commands.pullBranch(repoId),
    ...everythingOptions
  });
  const amendMessage = useMutation({
    mutationFn: (message: string) => commands.amendCommitMessage(repoId, message),
    ...everythingOptions
  });
  const undoCommit = useMutation({
    mutationFn: () => commands.undoLastCommit(repoId),
    ...everythingOptions
  });
  const push = useMutation({ mutationFn: () => commands.pushBranch(repoId), ...everythingOptions });
  const openPullRequest = useMutation({
    mutationFn: async () => {
      const url = await commands.getPullRequestUrl(repoId);
      if (!url) throw new Error(COPY.localRepo.toolbar.noRemote);
      await openUrl(url);
    },
    onError: (error: unknown) =>
      showError(
        COPY.localRepo.actionFailed,
        error instanceof Error ? error.message : describeError(error)
      )
  });

  return {
    stage,
    unstage,
    discard,
    ignore,
    commit,
    switchBranch,
    stashAndSwitch,
    createBranch,
    deleteBranch,
    fetch,
    pull,
    push,
    undoCommit,
    amendMessage,
    openPullRequest
  };
}
