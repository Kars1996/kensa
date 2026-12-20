// Run with: node --test src/lib/personal-model.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { issueKey, mrKeyOf } from './keys.ts';
import {
  branchKey,
  dueState,
  groupByScope,
  matchesFilter,
  noteTitle,
  reminderTime,
  resolveScopes,
  scopeLabel,
  showsDone,
  sortItems
} from './personal-model.ts';

const req = (iid, branch, workItemIds = [], projectId = 7, projectPath = 'Shop/web') => ({
  instanceId: 1,
  projectId,
  iid,
  projectPath,
  sourceBranch: branch,
  workItemIds
});

const facts = {
  requests: [
    req(12, 'feat/1242-rate-limit', [1242]),
    req(13, 'fix/other', []),
    req(14, 'feat/1242-rate-limit', [], 8, 'Shop/api')
  ],
  linkedIssues: { [mrKeyOf({ instanceId: 1, projectId: 7, iid: 13 })]: [900] },
  issueRequests: []
};

const ids = (refs) => refs.map((ref) => `${ref.kind}:${ref.key}`);

test('a local branch relates to its request on the same project, and to the issue it names', () => {
  const refs = resolveScopes(
    { kind: 'branch', instanceId: 1, projectPath: 'Shop/web', branch: 'feat/1242-rate-limit' },
    facts
  );
  assert.deepEqual(ids(refs), [
    `branch:${branchKey(1, 'Shop/web', 'feat/1242-rate-limit')}`,
    `request:${mrKeyOf({ instanceId: 1, projectId: 7, iid: 12 })}`,
    `issue:${issueKey({ instanceId: 1, id: 1242 })}`
  ]);
  assert.equal(refs[0].relation, 'here');
  assert.equal(refs[1].relation, 'linked');
});

test('a branch of another project with the same name is not related', () => {
  const refs = resolveScopes(
    { kind: 'branch', instanceId: 1, projectPath: 'Shop/api', branch: 'feat/1242-rate-limit' },
    facts
  );
  assert.ok(!ids(refs).includes(`request:${mrKeyOf({ instanceId: 1, projectId: 7, iid: 12 })}`));
  assert.ok(ids(refs).includes(`request:${mrKeyOf({ instanceId: 1, projectId: 8, iid: 14 })}`));
});

test('a request relates to its branch, linked issues and named issues', () => {
  const refs = resolveScopes({ kind: 'request', instanceId: 1, projectId: 7, iid: 13 }, facts);
  assert.deepEqual(ids(refs), [
    `request:${mrKeyOf({ instanceId: 1, projectId: 7, iid: 13 })}`,
    `branch:${branchKey(1, 'Shop/web', 'fix/other')}`,
    `issue:${issueKey({ instanceId: 1, id: 900 })}`
  ]);
});

test('an issue relates to the requests that link or name it, and their branches', () => {
  const refs = resolveScopes({ kind: 'issue', instanceId: 1, id: 1242 }, facts);
  assert.deepEqual(ids(refs).slice(0, 3), [
    `issue:${issueKey({ instanceId: 1, id: 1242 })}`,
    `request:${mrKeyOf({ instanceId: 1, projectId: 7, iid: 12 })}`,
    `branch:${branchKey(1, 'Shop/web', 'feat/1242-rate-limit')}`
  ]);
  const linked = resolveScopes({ kind: 'issue', instanceId: 1, id: 900 }, facts);
  assert.ok(ids(linked).includes(`request:${mrKeyOf({ instanceId: 1, projectId: 7, iid: 13 })}`));
  assert.ok(ids(linked).includes(`branch:${branchKey(1, 'Shop/web', 'fix/other')}`));
});

test('an issue page lists a request the inbox does not hold', () => {
  const refs = resolveScopes(
    { kind: 'issue', instanceId: 1, id: 5 },
    { ...facts, issueRequests: [{ instanceId: 1, projectId: 7, iid: 99 }] }
  );
  assert.ok(ids(refs).includes(`request:${mrKeyOf({ instanceId: 1, projectId: 7, iid: 99 })}`));
});

test('an unknown place has only itself, and no place appears twice', () => {
  assert.equal(resolveScopes({ kind: 'request', instanceId: 2, projectId: 1, iid: 1 }).length, 1);
  const refs = resolveScopes(
    { kind: 'issue', instanceId: 1, id: 1242 },
    {
      ...facts,
      issueRequests: [{ instanceId: 1, projectId: 7, iid: 12 }]
    }
  );
  assert.equal(new Set(ids(refs)).size, refs.length);
});

test('labels name the place', () => {
  assert.equal(
    scopeLabel({ kind: 'request', key: mrKeyOf({ instanceId: 1, projectId: 7, iid: 12 }) }),
    '!12'
  );
  assert.equal(scopeLabel({ kind: 'issue', key: issueKey({ instanceId: 1, id: 456 }) }), '#456');
  assert.equal(
    scopeLabel({ kind: 'branch', key: branchKey(1, 'Shop/web', 'feat/a:b') }),
    'feat/a:b'
  );
});

const item = (id, over = {}) => ({
  id,
  scopeKind: 'request',
  scopeKey: mrKeyOf({ instanceId: 1, projectId: 7, iid: 12 }),
  scopeLabel: '',
  repoId: null,
  kind: 'todo',
  body: `t${id}`,
  done: false,
  due: null,
  pinned: false,
  position: id,
  createdAt: id * 1000,
  updatedAt: id * 1000,
  doneAt: null,
  ...over
});

test('groups put the current place first and keep the order inside', () => {
  const refs = resolveScopes({ kind: 'request', instanceId: 1, projectId: 7, iid: 12 }, facts);
  const items = [
    item(1, { scopeKind: 'issue', scopeKey: issueKey({ instanceId: 1, id: 1242 }) }),
    item(2),
    item(3)
  ];
  const groups = groupByScope(items, refs);
  assert.deepEqual(
    groups.map((group) => group.scope.kind),
    ['request', 'issue']
  );
  assert.deepEqual(
    groups[0].items.map((entry) => entry.id),
    [2, 3]
  );
});

test('sorting: pinned first, then manual, newest or oldest', () => {
  const items = [item(1), item(2, { pinned: true }), item(3)];
  assert.deepEqual(
    sortItems(items, 'manual').map((entry) => entry.id),
    [2, 1, 3]
  );
  assert.deepEqual(
    sortItems(items, 'newest').map((entry) => entry.id),
    [2, 3, 1]
  );
  assert.deepEqual(
    sortItems(items, 'oldest').map((entry) => entry.id),
    [2, 1, 3]
  );
});

test('due dates stand against today', () => {
  const now = new Date(2026, 11, 1, 10, 0);
  assert.equal(dueState('2026-11-30', now), 'overdue');
  assert.equal(dueState('2026-12-01', now), 'today');
  assert.equal(dueState('2026-12-03', now), 'soon');
  assert.equal(dueState('2026-12-20', now), 'later');
  assert.equal(reminderTime('2026-12-01T14:30'), new Date(2026, 11, 1, 14, 30).getTime());
  assert.equal(reminderTime('2026-12-01', 9), new Date(2026, 11, 1, 9, 0).getTime());
});

test('filters and the done-item rule', () => {
  const now = new Date(2026, 11, 1, 10, 0);
  const overdue = item(1, { due: '2026-11-29' });
  const later = item(2, { due: '2026-12-25' });
  const done = item(3, { done: true, doneAt: Date.now() - 2 * 86_400_000 });
  assert.ok(matchesFilter(overdue, 'due', now));
  assert.ok(!matchesFilter(later, 'due', now));
  assert.ok(matchesFilter(done, 'done', now) && !matchesFilter(done, 'open', now));
  assert.ok(showsDone(done, 'show', 7));
  assert.ok(!showsDone(done, 'hide', 7));
  assert.ok(showsDone(done, 'afterDays', 7));
  assert.ok(!showsDone(done, 'afterDays', 1));
  assert.ok(showsDone(overdue, 'hide', 7));
});

test('a note is named by its first line', () => {
  assert.equal(noteTitle('\n## **Plan** for `x`\nmore'), 'Plan for x');
});

test('a branch with a work item number in its name relates to that issue, with or without a request', () => {
  const refs = resolveScopes(
    { kind: 'branch', instanceId: 1, projectPath: 'Shop/web', branch: 'feat/777-solo' },
    { ...facts, branchWorkItemIds: [777] }
  );
  assert.deepEqual(ids(refs), [
    `branch:${branchKey(1, 'Shop/web', 'feat/777-solo')}`,
    `issue:${issueKey({ instanceId: 1, id: 777 })}`
  ]);
});
