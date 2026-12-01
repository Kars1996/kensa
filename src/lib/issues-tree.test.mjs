// Run with: node --test src/lib/issues-tree.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ancestorsOf, branchKeys, buildTree, missingParents, wouldLoop } from './issues-tree.ts';

const make = (id, kind, parentId = null, updatedAt = '2026-01-01T00:00:00Z') => ({
  instanceId: 1,
  id,
  kind,
  parentId,
  updatedAt,
  title: `t${id}`
});

const epic = make(1, 'Epic');
const feature = make(2, 'Feature', 1);
const story = make(3, 'User Story', 2);
const task = make(4, 'Task', 3);
const lone = make(5, 'Bug');

const labels = (rows) =>
  rows.map((row) => (row.type === 'group' ? row.id : `${'-'.repeat(row.depth)}${row.issue.id}`));

test('issues nest under their parents, from epic down to task', () => {
  const rows = buildTree([task, epic, story, feature], [], new Set());
  assert.deepEqual(labels(rows), ['1', '-2', '--3', '---4']);
});

test('a lone story, task or bug goes to the Unparented group at the end', () => {
  const rows = buildTree([lone, epic, feature], [], new Set());
  assert.deepEqual(labels(rows), ['1', '-2', 'unparented', '5']);
});

test('a collapsed branch hides its children', () => {
  const rows = buildTree([epic, feature, story], [], new Set(['1:1']));
  assert.deepEqual(labels(rows), ['1']);
  assert.equal(rows[0].expandable, true);
  assert.equal(rows[0].expanded, false);
});

test('a fetched parent is added as a dimmed context row', () => {
  const rows = buildTree([story], [feature, epic], new Set());
  assert.deepEqual(labels(rows), ['1', '-2', '--3']);
  assert.deepEqual(
    rows.map((row) => row.context),
    [true, true, false]
  );
});

test('an issue whose parent is unknown stays a root', () => {
  const rows = buildTree([task], [], new Set());
  assert.deepEqual(labels(rows), ['4']);
});

test('siblings are ordered by level, then newest change', () => {
  const older = make(6, 'Task', 1, '2026-01-01T00:00:00Z');
  const newer = make(7, 'Task', 1, '2026-02-01T00:00:00Z');
  const feat = make(8, 'Feature', 1);
  const rows = buildTree([epic, older, newer, feat], [], new Set());
  assert.deepEqual(labels(rows), ['1', '-8', '-7', '-6']);
});

test('a cycle does not hang the tree', () => {
  const a = make(10, 'Task', 11);
  const b = make(11, 'Task', 10);
  assert.doesNotThrow(() => buildTree([a, b], [], new Set()));
});

test('missing parents are named once', () => {
  const found = missingParents([story, task, make(9, 'Task', 3)], [story]);
  assert.deepEqual(found, [{ instanceId: 1, id: 2 }]);
  assert.deepEqual(missingParents([task, make(9, 'Task', 3)], []), [{ instanceId: 1, id: 3 }]);
});

test('ancestors run from the nearest up, and a loop is refused', () => {
  const known = new Map([epic, feature, story, task].map((i) => [`1:${i.id}`, i]));
  assert.deepEqual(
    ancestorsOf(task, known).map((i) => i.id),
    [3, 2, 1]
  );
  assert.equal(wouldLoop(epic, task, known), true);
  assert.equal(wouldLoop(task, epic, known), false);
  assert.equal(wouldLoop(task, task, known), true);
});

test('branch keys name the issues that have children', () => {
  assert.deepEqual(branchKeys([epic, feature, story], []).sort(), ['1:1', '1:2']);
});
