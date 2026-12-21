import { useMutation, useQueryClient } from '@tanstack/react-query';

import { toast } from '@/components/global/toaster';
import type { Issue, IssueDetail } from '@/lib/bindings.gen';
import { describeError } from '@/lib/ipc';
import { idsByInstance, issuesToConvert, summarizeKindChange } from '@/lib/issues-kind';
import { applyChange } from '@/lib/issues-model';
import { api, useIssueFixtures } from '@/lib/issues-queries/core';
import { patchCaches } from '@/lib/issues-queries/mutations';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

/**
 * Turn many issues into another kind. The rows show the new kind at once. An issue the host refuses
 * goes back to its old kind, and the message says how many changed and which ones did not.
 */
export function useIssueKindChange() {
  const client = useQueryClient();
  const fixtures = useIssueFixtures();
  const { showError } = useShellActions();

  return useMutation({
    mutationFn: async ({ issues, kind }: { issues: Issue[]; kind: string }) => {
      const asked = issuesToConvert(issues, kind);
      const results = await Promise.all(
        idsByInstance(asked).map(async ({ instanceId, ids }) => ({
          instanceId,
          result: await api(fixtures).changeKinds(instanceId, ids, kind)
        }))
      );
      return { asked, results };
    },
    onMutate: async ({ issues, kind }) => {
      await client.cancelQueries({ queryKey: queryKeys.issues });
      for (const issue of issuesToConvert(issues, kind)) {
        patchCaches(client, issue, (row) => applyChange(row, { kind }));
      }
    },
    onError: (error, { issues, kind }) => {
      for (const issue of issuesToConvert(issues, kind)) patchCaches(client, issue, () => issue);
      showError(COPY.issues.errors.changeKind, describeError(error));
    },
    onSuccess: ({ asked, results }) => {
      const outcome = summarizeKindChange(asked, results);
      for (const { result } of results) {
        for (const detail of result.changed) {
          patchCaches(client, detail.issue, () => detail.issue);
          client.setQueriesData<IssueDetail>({ queryKey: [...queryKeys.issues, 'detail'] }, (old) =>
            old &&
            old.issue.instanceId === detail.issue.instanceId &&
            old.issue.id === detail.issue.id
              ? detail
              : old
          );
        }
      }
      for (const { issue } of outcome.failed) patchCaches(client, issue, () => issue);
      // A filter on the kind can now hold other rows.
      void client.invalidateQueries({ queryKey: [...queryKeys.issues, 'list'] });
      const copy = COPY.issues.kindChange;
      if (outcome.failed.length === 0) {
        toast(copy.done(outcome.changed));
        return;
      }
      showError(
        copy.partial(outcome.changed, outcome.failed.length),
        outcome.failed.map(({ issue, message }) => `${issue.key}: ${message}`).join('\n')
      );
    }
  });
}
