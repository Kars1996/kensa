import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Issue } from '@/lib/bindings.gen';
import { commands, describeError } from '@/lib/ipc';
import {
  fixtureCommitIssues,
  fixtureLinkCommit,
  fixtureUnlinkCommit
} from '@/lib/issues-fixtures/requests';
import { useIssueFixtures } from '@/lib/issues-queries/core';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

/** Where the work items of a local repo live: the organisation and the project and repo in it. */
export type RepoWorkItemTarget = { instanceId: number; project: string; repo: string };

const commitIssuesQuery = (fixtures: boolean, target: RepoWorkItemTarget, sha: string) =>
  queryOptions({
    queryKey: queryKeys.commitIssues(fixtures, target.instanceId, target.project, target.repo, sha),
    queryFn: () =>
      fixtures
        ? fixtureCommitIssues(sha)
        : commands.listIssuesForCommit(target.instanceId, target.project, target.repo, sha),
    // A pushed commit keeps its links until someone changes them, so they are not asked for often.
    staleTime: 5 * 60_000
  });

/**
 * The work items a pushed commit is linked to. It asks the host once per commit and keeps the
 * answer, and it stays off for a commit that is not pushed yet, which the host does not know.
 */
export function useCommitIssues(target: RepoWorkItemTarget | null, sha: string, enabled: boolean) {
  const fixtures = useIssueFixtures();
  return useQuery({
    ...commitIssuesQuery(fixtures, target ?? { instanceId: 0, project: '', repo: '' }, sha),
    enabled: enabled && target !== null && sha !== ''
  });
}

type CommitLinkVariables = { sha: string; issue: Issue };

/** Link a pushed commit to a work item, or take the link away. It shows at once. */
export function useCommitLinks(target: RepoWorkItemTarget | null) {
  const client = useQueryClient();
  const fixtures = useIssueFixtures();
  const { showError } = useShellActions();
  const keyOf = (sha: string) =>
    queryKeys.commitIssues(
      fixtures,
      target?.instanceId ?? 0,
      target?.project ?? '',
      target?.repo ?? '',
      sha
    );

  const options = (linking: boolean) => ({
    mutationFn: async ({ sha, issue }: CommitLinkVariables) => {
      if (!target) return;
      if (fixtures) {
        await (linking ? fixtureLinkCommit : fixtureUnlinkCommit)(sha, issue.id);
        return;
      }
      await (linking ? commands.linkCommitToIssue : commands.unlinkCommitFromIssue)(
        target.instanceId,
        target.project,
        target.repo,
        sha,
        issue.id
      );
    },
    onMutate: async ({ sha, issue }: CommitLinkVariables) => {
      const key = keyOf(sha);
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<Issue[]>(key);
      client.setQueryData<Issue[]>(key, (old) => {
        const rest = (old ?? []).filter((row) => row.id !== issue.id);
        return linking ? [...rest, issue] : rest;
      });
      return { key, before };
    },
    onError: (
      error: unknown,
      _vars: CommitLinkVariables,
      context: { key: ReturnType<typeof keyOf>; before: Issue[] | undefined } | undefined
    ) => {
      if (context) client.setQueryData(context.key, context.before);
      showError(
        linking ? COPY.issues.errors.link : COPY.issues.errors.unlink,
        describeError(error)
      );
    },
    onSettled: (_data: unknown, _error: unknown, { sha, issue }: CommitLinkVariables) => {
      void client.invalidateQueries({ queryKey: keyOf(sha) });
      // The commit now shows, or no longer shows, on the page of the work item.
      void client.invalidateQueries({
        queryKey: queryKeys.issueDetail(fixtures, target?.instanceId ?? 0, issue.id)
      });
    }
  });
  return { link: useMutation(options(true)), unlink: useMutation(options(false)) };
}
