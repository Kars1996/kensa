import { useMutation, useQueryClient } from '@tanstack/react-query';

import { commands, describeError, type MergeOptions, type MergeRequestUpdate } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

/** Changes to one merge request. Each returns the new state, so the page updates at once. */
export function useMergeRequestActions(instanceId: number, projectId: number, iid: number) {
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const key = queryKeys.mergeRequest(instanceId, projectId, iid);

  const options = {
    onSuccess: (detail: Awaited<ReturnType<typeof commands.getMergeRequest>>) => {
      queryClient.setQueryData(key, detail);
      // The inbox rows hold the title and labels. Mark them stale so the next sync replaces them.
      void queryClient.invalidateQueries({ queryKey: queryKeys.pastMergeRequests('merged') });
      void queryClient.invalidateQueries({ queryKey: queryKeys.pastMergeRequests('closed') });
    },
    onError: (error: unknown) => showError(COPY.mr.actionFailed, describeError(error))
  };

  const update = useMutation({
    mutationFn: (changes: Partial<MergeRequestUpdate>) =>
      commands.updateMergeRequest(instanceId, projectId, iid, {
        title: null,
        description: null,
        reviewerIds: null,
        assigneeIds: null,
        labels: null,
        milestoneId: null,
        stateEvent: null,
        ...changes
      }),
    ...options
  });
  const rerequest = useMutation({
    mutationFn: (username: string) =>
      commands.rerequestReview(instanceId, projectId, iid, username),
    onError: options.onError,
    // GitLab writes a note when a review is asked for again, so the thread list changes.
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.discussions(instanceId, projectId, iid) })
  });
  const approve = useMutation({
    mutationFn: (value: boolean) => commands.approveMergeRequest(instanceId, projectId, iid, value),
    ...options
  });
  const merge = useMutation({
    mutationFn: (value: MergeOptions) =>
      commands.mergeMergeRequest(instanceId, projectId, iid, value),
    ...options
  });
  const rebase = useMutation({
    mutationFn: () => commands.rebaseMergeRequest(instanceId, projectId, iid),
    ...options
  });

  return { update, rerequest, approve, merge, rebase };
}
