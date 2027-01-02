import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  commands,
  describeError,
  type CommentPosition,
  type ReviewDecision,
  type ThreadStatus
} from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

type CommentInput = {
  body: string;
  /** Set to answer in a thread. */
  replyTo?: string | null;
  /** Set to comment on a line of the diff. */
  position?: CommentPosition | null;
};

/** Comments, threads and the pending review of one merge request. */
export function useReviewActions(instanceId: number, projectId: number, iid: number) {
  const queryClient = useQueryClient();
  const { showError } = useShellActions();

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.discussions(instanceId, projectId, iid)
      }),
      queryClient.invalidateQueries({ queryKey: queryKeys.drafts(instanceId, projectId, iid) })
    ]);
  const options = {
    onError: (error: unknown) => showError(COPY.review.failed, describeError(error)),
    onSettled: refresh
  };

  /** A comment that goes out now. */
  const comment = useMutation({
    mutationFn: ({ body, replyTo, position }: CommentInput) =>
      position
        ? commands.postDiffComment(instanceId, projectId, iid, body, position)
        : commands.postComment(instanceId, projectId, iid, body, replyTo ?? null),
    ...options
  });
  /** A comment saved in the pending review. Nobody sees it before the review is submitted. */
  const draft = useMutation({
    mutationFn: ({ body, replyTo, position }: CommentInput) =>
      commands.addDraftNote(instanceId, projectId, iid, body, position ?? null, replyTo ?? null),
    ...options
  });
  /** What a comment box calls: save in the review or post now. It rejects when the host refuses. */
  const send = (mode: 'draft' | 'now', input: CommentInput) =>
    (mode === 'draft' ? draft : comment).mutateAsync(input);
  const removeDraft = useMutation({
    mutationFn: (draftId: number) => commands.deleteDraftNote(instanceId, projectId, iid, draftId),
    ...options
  });
  const resolve = useMutation({
    mutationFn: ({ discussionId, resolved }: { discussionId: string; resolved: boolean }) =>
      commands.resolveThread(instanceId, projectId, iid, discussionId, resolved),
    ...options
  });
  const setStatus = useMutation({
    mutationFn: ({ discussionId, status }: { discussionId: string; status: ThreadStatus }) =>
      commands.setThreadStatus(instanceId, projectId, iid, discussionId, status),
    ...options
  });
  const submit = useMutation({
    mutationFn: ({ summary, decision }: { summary: string; decision: ReviewDecision }) =>
      commands.submitReview(instanceId, projectId, iid, summary, decision),
    onSuccess: (detail) => {
      queryClient.setQueryData(queryKeys.mergeRequest(instanceId, projectId, iid), detail);
    },
    ...options
  });

  return { comment, draft, send, removeDraft, resolve, setStatus, submit };
}
