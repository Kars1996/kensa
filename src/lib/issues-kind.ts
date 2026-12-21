import type { Issue, IssueOptions, KindChangeResult } from './bindings.gen.ts';
import { issueKey } from './keys.ts';

/** The issues a kind change would alter: the ones that do not have that kind yet. */
export function issuesToConvert(issues: Issue[], kind: string): Issue[] {
  return issues.filter((issue) => issue.kind !== kind);
}

/** Issue numbers per account, as a host is asked once for all of its issues. */
export function idsByInstance(issues: Issue[]): Array<{ instanceId: number; ids: number[] }> {
  const groups = new Map<number, number[]>();
  for (const issue of issues) {
    groups.set(issue.instanceId, [...(groups.get(issue.instanceId) ?? []), issue.id]);
  }
  return [...groups].map(([instanceId, ids]) => ({ instanceId, ids }));
}

/** The kinds every group of issues offers, in the order of the first, so a pick fits all of them. */
export function commonKinds(options: Array<IssueOptions | undefined>): string[] {
  const [first, ...rest] = options.map((entry) => entry?.kinds ?? []);
  return (first ?? []).filter((kind) => rest.every((list) => list.includes(kind)));
}

export type KindOutcome = {
  changed: number;
  failed: Array<{ issue: Issue; message: string }>;
};

/** What happened to the issues asked for: how many changed and which ones failed, with the reason. */
export function summarizeKindChange(
  asked: Issue[],
  results: Array<{ instanceId: number; result: KindChangeResult }>
): KindOutcome {
  const byKey = new Map(asked.map((issue) => [issueKey(issue), issue]));
  const failed: KindOutcome['failed'] = [];
  let changed = 0;
  for (const { instanceId, result } of results) {
    changed += result.changed.length;
    for (const failure of result.failed) {
      const issue = byKey.get(issueKey({ instanceId, id: failure.id }));
      if (issue) failed.push({ issue, message: failure.message });
    }
  }
  return { changed, failed };
}
