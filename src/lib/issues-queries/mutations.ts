import { useCallback } from 'react';

import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';

import type {
  Issue,
  IssueComment,
  IssueDetail,
  IssuePage,
  IssuePatch,
  NewIssue
} from '@/lib/bindings.gen';
import type { HostInfo } from '@/lib/hosts';
import { describeError } from '@/lib/ipc';
import { applyChange, type RowChange } from '@/lib/issues-model';
import { api, useIssueFixtures } from '@/lib/issues-queries/core';
import { issueKey } from '@/lib/keys';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';
import type { UploadSource } from '@/lib/uploads';

import { COPY } from '@/constants';

/** Run a change on every copy of one issue the cache holds, in lists and in its own page. */
export function patchCaches(
  client: QueryClient,
  issue: Pick<Issue, 'instanceId' | 'id'>,
  change: (issue: Issue) => Issue
) {
  const same = (other: Pick<Issue, 'instanceId' | 'id'>) => issueKey(other) === issueKey(issue);
  client.setQueriesData<IssuePage>(
    { queryKey: [...queryKeys.issues, 'list'] },
    (old) => old && { ...old, issues: old.issues.map((row) => (same(row) ? change(row) : row)) }
  );
  client.setQueriesData<IssueDetail>({ queryKey: [...queryKeys.issues, 'detail'] }, (old) =>
    old
      ? {
          ...old,
          issue: same(old.issue) ? change(old.issue) : old.issue,
          children: old.children.map((row) => (same(row) ? change(row) : row)),
          related: old.related.map((link) =>
            same(link.issue) ? { ...link, issue: change(link.issue) } : link
          ),
          parent: old.parent && same(old.parent) ? change(old.parent) : old.parent
        }
      : old
  );
}

/** An issue page with the parts of an edit that are not on the row already in it. */
const withEdit = (detail: IssueDetail, patch: IssuePatch): IssueDetail => ({
  ...detail,
  fields: detail.fields.map((field) => {
    const change = patch.fields?.find((item) => item.field === field.field);
    return change ? { ...field, value: change.value } : field;
  }),
  related: detail.related.filter(
    (link) => link.kind !== patch.unlink?.kind || link.issue.id !== patch.unlink.id
  ),
  description: patch.description ?? detail.description,
  texts: detail.texts.map((text) => ({
    ...text,
    body: patch.texts?.find((item) => item.field === text.field)?.body ?? text.body
  }))
});

type UpdateVariables = { issue: Issue; patch: IssuePatch; change: RowChange };

/**
 * Changes to issues. A change shows on the row at once and is taken back with an error when the
 * host refuses it. Each issue is rolled back on its own, so a bulk change that half fails keeps
 * the part that worked.
 */
export function useIssueActions() {
  const client = useQueryClient();
  const fixtures = useIssueFixtures();
  const { showError } = useShellActions();
  const detailKey = (issue: Pick<Issue, 'instanceId' | 'id'>) =>
    queryKeys.issueDetail(fixtures, issue.instanceId, issue.id);

  const update = useMutation({
    mutationFn: ({ issue, patch }: UpdateVariables) =>
      api(fixtures).update(issue.instanceId, issue.id, patch),
    onMutate: async ({ issue, patch, change }) => {
      await client.cancelQueries({ queryKey: queryKeys.issues });
      patchCaches(client, issue, (row) => applyChange(row, change));
      client.setQueriesData<IssueDetail>({ queryKey: [...queryKeys.issues, 'detail'] }, (old) =>
        old && issueKey(old.issue) === issueKey(issue) ? withEdit(old, patch) : old
      );
    },
    onError: (error, { issue }) => {
      patchCaches(client, issue, () => issue);
      // Texts, fields and links are not on the row, so the page asks again for what is saved.
      void client.invalidateQueries({ queryKey: [...queryKeys.issues, 'detail'] });
      showError(COPY.issues.errors.update, describeError(error));
    },
    onSuccess: (detail, { issue }) => {
      client.setQueryData(detailKey(issue), detail);
      patchCaches(client, issue, () => detail.issue);
    }
  });

  const withComments = (
    issue: Pick<Issue, 'instanceId' | 'id'>,
    change: (comments: IssueComment[]) => IssueComment[]
  ) => {
    client.setQueryData<IssueDetail>(detailKey(issue), (old) => {
      if (!old) return old;
      const comments = change(old.comments);
      return { ...old, comments, issue: { ...old.issue, commentCount: comments.length } };
    });
    patchCaches(client, issue, (row) => {
      const count = client.getQueryData<IssueDetail>(detailKey(issue))?.comments.length;
      return count === undefined ? row : { ...row, commentCount: count };
    });
  };

  const comment = useMutation({
    mutationFn: ({ issue, body }: { issue: Pick<Issue, 'instanceId' | 'id'>; body: string }) =>
      api(fixtures).comment(issue.instanceId, issue.id, body),
    onSuccess: (created: IssueComment, { issue }) =>
      withComments(issue, (comments) => [...comments, created]),
    onError: (error) => showError(COPY.issues.errors.comment, describeError(error))
  });

  const editComment = useMutation({
    mutationFn: ({
      issue,
      commentId,
      body
    }: {
      issue: Pick<Issue, 'instanceId' | 'id'>;
      commentId: string;
      body: string;
    }) => api(fixtures).editComment(issue.instanceId, issue.id, commentId, body),
    onSuccess: (changed: IssueComment, { issue }) =>
      withComments(issue, (comments) =>
        comments.map((item) => (item.id === changed.id ? changed : item))
      ),
    onError: (error) => showError(COPY.issues.errors.editComment, describeError(error))
  });

  const deleteComment = useMutation({
    mutationFn: ({
      issue,
      commentId
    }: {
      issue: Pick<Issue, 'instanceId' | 'id'>;
      commentId: string;
    }) => api(fixtures).deleteComment(issue.instanceId, issue.id, commentId),
    onSuccess: (_done, { issue, commentId }) =>
      withComments(issue, (comments) => comments.filter((item) => item.id !== commentId)),
    onError: (error) => showError(COPY.issues.errors.deleteComment, describeError(error))
  });

  const create = useMutation({
    mutationFn: ({ instanceId, issue }: { instanceId: number; issue: NewIssue }) =>
      api(fixtures).create(instanceId, issue),
    onSuccess: () => client.invalidateQueries({ queryKey: [...queryKeys.issues, 'list'] }),
    onError: (error) => showError(COPY.issues.create.failed, describeError(error))
  });

  return { update, comment, editComment, deleteComment, create };
}

/**
 * The upload for an issue editor: the file goes to the organisation's attachment store, and with an
 * issue number it is attached to that issue too. The editor puts the returned markdown in the text.
 */
export function useIssueUpload(instanceId: number, issueId: number | null) {
  const fixtures = useIssueFixtures();
  return useCallback(
    (source: UploadSource, host: HostInfo) =>
      api(fixtures).upload({ kind: 'issue', host, instanceId, issueId }, source),
    [fixtures, instanceId, issueId]
  );
}
