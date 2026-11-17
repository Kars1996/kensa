import { useMemo } from 'react';

import { useQueries, useQuery } from '@tanstack/react-query';

import { useSetting } from '@/hooks/use-setting';
import { evaluateFlags, summarizePatch, type Flag } from '@/lib/flags';
import {
  inboxQuery,
  instancesQuery,
  mergeRequestPatchQuery,
  mergeRequestQuery
} from '@/lib/queries';

// Looking at every request would cost a patch each. The first ones are the ones that wait longest.
const MAX_CHECKED = 20;

const rowKey = (row: { instanceId: number; projectId: number; iid: number }) =>
  `${row.instanceId}:${row.projectId}:${row.iid}`;

/**
 * The review requests that trip a flag rule, with the rules that matched. A request is checked
 * from its patch, which the core caches by commit, so each one costs a download only once.
 * With every rule off nothing is fetched.
 */
export function useFlagged() {
  const [rules] = useSetting('flagRules');
  const [categories] = useSetting('fileCategories');
  const { data: rows = [] } = useQuery(inboxQuery);
  const { data: instances = [] } = useQuery(instancesQuery);
  const active = rules.some((rule) => rule.enabled);
  const waiting = useMemo(
    () =>
      active
        ? rows
            .filter(
              (row) =>
                row.reason === 'review' &&
                instances.find((item) => item.id === row.instanceId)?.kind !== 'github'
            )
            .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
            .slice(0, MAX_CHECKED)
        : [],
    [rows, instances, active]
  );

  const details = useQueries({
    queries: waiting.map((row) => mergeRequestQuery(row.instanceId, row.projectId, row.iid))
  });
  const patches = useQueries({
    queries: waiting.map((row, index) => {
      const headSha = details[index]?.data?.headSha ?? '';
      return {
        ...mergeRequestPatchQuery(row.instanceId, row.projectId, row.iid, headSha),
        enabled: headSha !== ''
      };
    })
  });

  // `patches` is a new array on every render. Its data changes are what matter.
  const stamp = patches.map((patch) => patch.dataUpdatedAt).join();
  return useMemo(() => {
    void stamp;
    const flagged = new Map<string, Flag[]>();
    waiting.forEach((row, index) => {
      const patch = patches[index]?.data;
      if (!patch) return;
      const flags = evaluateFlags(rules, categories, summarizePatch(patch));
      if (flags.length > 0) flagged.set(rowKey(row), flags);
    });
    return flagged;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, rules, categories, stamp]);
}

export { rowKey as flaggedKey };
