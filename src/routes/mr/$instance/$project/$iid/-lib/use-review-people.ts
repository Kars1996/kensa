import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  commands,
  describeError,
  type MergeRequestDetail,
  type Person,
  type ReviewerVote
} from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

/** A person as the pickers know them: the id the host adds by, the name and the sign-in name. */
export type Pickable = { id: string; name: string; username: string };

type Context = { previous: MergeRequestDetail | undefined };

const same = (a: { username: string }, b: { username: string }) =>
  a.username.toLowerCase() === b.username.toLowerCase();

function personOf(who: Pickable): Person {
  return { id: 0, name: who.name || who.username, username: who.username, avatarUrl: null };
}

/** The detail as it will be once a reviewer is added. The host's own answer replaces it soon after. */
function withReviewer(detail: MergeRequestDetail, who: Pickable, required: boolean) {
  if (detail.reviewers.some((item) => same(item, who))) return detail;
  const person = personOf(who);
  const added: ReviewerVote = { person, vote: 'none', required, team: false };
  const votes = [...detail.reviewerVotes, added];
  return { ...detail, reviewers: [...detail.reviewers, person], reviewerVotes: votes };
}

function withoutReviewer(detail: MergeRequestDetail, who: { username: string }) {
  return {
    ...detail,
    reviewers: detail.reviewers.filter((item) => !same(item, who)),
    reviewerVotes: detail.reviewerVotes.filter((item) => !same(item.person, who))
  };
}

function withRequired(detail: MergeRequestDetail, who: { username: string }, on: boolean) {
  return {
    ...detail,
    reviewerVotes: detail.reviewerVotes.map((item) =>
      same(item.person, who) ? { ...item, required: on } : item
    )
  };
}

function withAssignee(detail: MergeRequestDetail, who: Pickable, add: boolean) {
  const rest = detail.assignees.filter((item) => !same(item, who));
  return { ...detail, assignees: add ? [...rest, personOf(who)] : rest };
}

/**
 * Reviewers, assignees and labels of one request on any host. Each change shows at once, then the
 * host's answer replaces it. A refusal puts the old state back and tells the person why.
 */
export function useReviewPeople(instanceId: number, projectId: number, iid: number) {
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const key = queryKeys.mergeRequest(instanceId, projectId, iid);

  function change<V>(
    title: string,
    call: (value: V) => Promise<MergeRequestDetail>,
    patch: (detail: MergeRequestDetail, value: V) => MergeRequestDetail
  ) {
    return {
      mutationFn: call,
      onMutate: async (value: V): Promise<Context> => {
        await queryClient.cancelQueries({ queryKey: key });
        const previous = queryClient.getQueryData<MergeRequestDetail>(key);
        if (previous) queryClient.setQueryData(key, patch(previous, value));
        return { previous };
      },
      onError: (error: unknown, _value: V, context: Context | undefined) => {
        if (context?.previous) queryClient.setQueryData(key, context.previous);
        showError(title, describeError(error));
      },
      onSuccess: (detail: MergeRequestDetail) => queryClient.setQueryData(key, detail)
    };
  }

  const addReviewer = useMutation(
    change<{ who: Pickable; required: boolean }>(
      COPY.mr.people.failed,
      ({ who, required }) =>
        commands.changeReviewer(instanceId, projectId, iid, 'add', who, required),
      (detail, { who, required }) => withReviewer(detail, who, required)
    )
  );
  const removeReviewer = useMutation(
    change<Pickable>(
      COPY.mr.people.failed,
      (who) => commands.changeReviewer(instanceId, projectId, iid, 'remove', who, false),
      withoutReviewer
    )
  );
  const setRequired = useMutation(
    change<{ who: Pickable; required: boolean }>(
      COPY.mr.people.failed,
      ({ who, required }) =>
        commands.changeReviewer(instanceId, projectId, iid, 'setRequired', who, required),
      (detail, { who, required }) => withRequired(detail, who, required)
    )
  );
  const addAssignee = useMutation(
    change<Pickable>(
      COPY.mr.people.assigneeFailed,
      (who) => commands.changeAssignee(instanceId, projectId, iid, true, who),
      (detail, who) => withAssignee(detail, who, true)
    )
  );
  const removeAssignee = useMutation(
    change<Pickable>(
      COPY.mr.people.assigneeFailed,
      (who) => commands.changeAssignee(instanceId, projectId, iid, false, who),
      (detail, who) => withAssignee(detail, who, false)
    )
  );
  const setLabels = useMutation(
    change<string[]>(
      COPY.mr.people.labelsFailed,
      (labels) => commands.changeLabels(instanceId, projectId, iid, labels),
      (detail, labels) => ({ ...detail, labels })
    )
  );

  return { addReviewer, removeReviewer, setRequired, addAssignee, removeAssignee, setLabels };
}
