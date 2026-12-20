import { useCallback } from 'react';

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { toast } from '@/components/global/toaster';
import type { DeletedIssue, Issue, IssueDetail, IssuePage } from '@/lib/bindings.gen';
import { describeError } from '@/lib/ipc';
import { api, useIssueFixtures, useIssueInstances } from '@/lib/issues-queries/core';
import { issueKey } from '@/lib/keys';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

type ListSnapshot = Array<[readonly unknown[], IssuePage | undefined]>;

const fewer = (count: number | null, by: number) =>
  count === null ? null : Math.max(0, count - by);

/** Take issues out of every cached list, and let their sub-issues lose the parent. */
function dropRows(client: QueryClient, issues: Issue[]) {
  const gone = new Set(issues.map(issueKey));
  client.setQueriesData<IssuePage>({ queryKey: [...queryKeys.issues, 'list'] }, (old) => {
    if (!old) return old;
    const kept = old.issues.filter((row) => !gone.has(issueKey(row))).map(withoutGoneLinks);
    return {
      ...old,
      issues: kept,
      total: Math.max(0, old.total - (old.issues.length - kept.length))
    };
  });
  // A parent that is open in a page no longer lists the deleted sub-issue, and a sub-issue that is
  // open loses its parent. Without this the page shows a row that is gone until the next read.
  client.setQueriesData<IssueDetail>({ queryKey: [...queryKeys.issues, 'detail'] }, (old) => {
    if (!old) return old;
    const children = old.children.filter((row) => !gone.has(issueKey(row)));
    const parentGone = old.parent !== null && gone.has(issueKey(old.parent));
    if (children.length === old.children.length && !parentGone) return old;
    return {
      ...old,
      children,
      parent: parentGone ? null : old.parent,
      issue: {
        ...withoutGoneLinks(old.issue),
        childCount: fewer(old.issue.childCount, old.children.length - children.length)
      }
    };
  });

  /** A row that lost its parent has none, and a parent that lost a sub-issue counts one less. */
  function withoutGoneLinks(row: Issue): Issue {
    const lost = issues.filter(
      (item) => item.instanceId === row.instanceId && item.parentId === row.id
    ).length;
    const orphan =
      row.parentId !== null && gone.has(issueKey({ instanceId: row.instanceId, id: row.parentId }));
    if (!orphan && lost === 0) return row;
    return {
      ...row,
      parentId: orphan ? null : row.parentId,
      childCount: fewer(row.childCount, lost)
    };
  }
}

/**
 * Delete issues. They leave the lists at once. Each is asked of the host on its own, so one that is
 * refused comes back while the others stay gone. A success says so with a line that can undo it.
 */
export function useIssueDeletion() {
  const client = useQueryClient();
  const fixtures = useIssueFixtures();
  const { showError } = useShellActions();

  const restoreRows = useCallback(
    async (
      items: Array<Pick<Issue, 'instanceId' | 'project' | 'id' | 'key'>>,
      snapshot: ListSnapshot
    ) => {
      // The rows are back on screen first. The host brings them back after.
      for (const [key, data] of snapshot) client.setQueryData(key, data);
      const settled = await Promise.allSettled(
        items.map((item) => api(fixtures).restore(item.instanceId, item.project, item.id))
      );
      const failed = items.filter((_item, index) => settled[index].status === 'rejected');
      if (failed.length > 0) {
        const first = settled.find((result) => result.status === 'rejected');
        showError(
          COPY.issues.errors.restore,
          describeError(first?.status === 'rejected' ? first.reason : '')
        );
      }
      void client.invalidateQueries({ queryKey: [...queryKeys.issues] });
      return failed.length;
    },
    [client, fixtures, showError]
  );

  const remove = useCallback(
    async (issues: Issue[]) => {
      if (issues.length === 0) return;
      const snapshot: ListSnapshot = client.getQueriesData<IssuePage>({
        queryKey: [...queryKeys.issues, 'list']
      });
      dropRows(client, issues);
      const settled = await Promise.allSettled(
        issues.map((issue) =>
          api(fixtures).remove(issue.instanceId, issue.project, issue.id, false)
        )
      );
      const done = issues.filter((_issue, index) => settled[index].status === 'fulfilled');
      const failed = issues.filter((_issue, index) => settled[index].status === 'rejected');
      if (failed.length > 0) {
        // The failed rows return with the lists as they were. The deleted ones go again.
        for (const [key, data] of snapshot) client.setQueryData(key, data);
        dropRows(client, done);
        const first = settled.find((result) => result.status === 'rejected');
        showError(
          COPY.issues.errors.delete,
          describeError(first?.status === 'rejected' ? first.reason : '')
        );
      }
      for (const issue of done) {
        client.removeQueries({
          queryKey: queryKeys.issueDetail(fixtures, issue.instanceId, issue.id)
        });
      }
      void client.invalidateQueries({ queryKey: queryKeys.issueDeleted(fixtures) });
      if (done.length === 0) return;
      const copy = COPY.issues.delete;
      toast(done.length === 1 ? copy.done(done[0].key) : copy.doneMany(done.length), {
        ms: UNDO_TOAST_MS,
        action: { label: copy.undo, run: () => void restoreRows(done, snapshot) }
      });
    },
    [client, fixtures, restoreRows, showError]
  );

  return { remove };
}

/** How long the "Deleted" line offers Undo. */
const UNDO_TOAST_MS = 10_000;

/** The issues in the recycle bin of every connected host. Read when the view opens. */
export function useDeletedIssues(enabled: boolean) {
  const fixtures = useIssueFixtures();
  const { instances } = useIssueInstances();
  return useQuery({
    queryKey: [...queryKeys.issueDeleted(fixtures), instances.map((instance) => instance.id)],
    queryFn: async (): Promise<DeletedIssue[]> => {
      const lists = await Promise.all(
        instances.map((instance) => api(fixtures).listDeleted(instance.id))
      );
      return lists.flat().sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    },
    enabled: enabled && instances.length > 0,
    staleTime: 0
  });
}

/** Restore or permanently delete items of the recycle bin. */
export function useDeletedActions() {
  const client = useQueryClient();
  const fixtures = useIssueFixtures();
  const { showError } = useShellActions();
  const refresh = () => {
    void client.invalidateQueries({ queryKey: queryKeys.issueDeleted(fixtures) });
    void client.invalidateQueries({ queryKey: [...queryKeys.issues, 'list'] });
  };
  const restore = useMutation({
    mutationFn: (item: DeletedIssue) =>
      api(fixtures).restore(item.instanceId, item.project, item.id),
    onSuccess: (_issue, item) => {
      toast(COPY.issues.delete.restored(item.key));
      refresh();
    },
    onError: (error) => showError(COPY.issues.errors.restore, describeError(error))
  });
  const destroy = useMutation({
    mutationFn: (item: DeletedIssue) =>
      api(fixtures).destroy(item.instanceId, item.project, item.id),
    onSuccess: (_done, item) => {
      toast(COPY.issues.delete.destroyed(item.key));
      client.removeQueries({ queryKey: queryKeys.issueDetail(fixtures, item.instanceId, item.id) });
      refresh();
    },
    onError: (error) => showError(COPY.issues.errors.delete, describeError(error))
  });
  return { restore, destroy };
}
