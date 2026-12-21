import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Issue, IssueOptions, KindChangeResult } from './bindings.gen.ts';
import { commonKinds, idsByInstance, issuesToConvert, summarizeKindChange } from './issues-kind.ts';

const issue = (instanceId: number, id: number, kind: string) => ({ instanceId, id, kind }) as Issue;
const options = (kinds: string[]) => ({ kinds }) as IssueOptions;

test('only issues of another kind are converted', () => {
  const rows = [issue(1, 1, 'Task'), issue(1, 2, 'Issue')];
  assert.deepEqual(
    issuesToConvert(rows, 'Issue').map((row) => row.id),
    [1]
  );
});

test('ids are grouped per account', () => {
  const rows = [issue(1, 1, 'Task'), issue(2, 7, 'Task'), issue(1, 3, 'Task')];
  assert.deepEqual(idsByInstance(rows), [
    { instanceId: 1, ids: [1, 3] },
    { instanceId: 2, ids: [7] }
  ]);
});

test('only kinds every project has are offered', () => {
  assert.deepEqual(
    commonKinds([options(['Bug', 'Task', 'Issue']), options(['Task', 'Issue']), undefined]),
    []
  );
  assert.deepEqual(commonKinds([options(['Bug', 'Task', 'Issue']), options(['Task', 'Issue'])]), [
    'Task',
    'Issue'
  ]);
});

test('a summary counts the changed and names the failed', () => {
  const rows = [issue(1, 1, 'Task'), issue(1, 2, 'Task'), issue(2, 5, 'Task')];
  const result = (changed: number[], failed: Array<[number, string]>) =>
    ({
      changed: changed.map((id) => ({ issue: { id } })),
      failed: failed.map(([id, message]) => ({ id, message }))
    }) as unknown as KindChangeResult;
  const outcome = summarizeKindChange(rows, [
    { instanceId: 1, result: result([1], [[2, 'rule']]) },
    { instanceId: 2, result: result([5], []) }
  ]);
  assert.equal(outcome.changed, 2);
  assert.deepEqual(
    outcome.failed.map((entry) => [entry.issue.id, entry.message]),
    [[2, 'rule']]
  );
});
