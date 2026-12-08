// Run with: node --test src/lib/issues-requests.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  childrenOfIssue,
  fitsRequestFilter,
  requestKey,
  summarizeStates,
  unresolvedIds,
  withKnownRequests
} from './issues-requests.ts';

const issue = (id, requestIds, state, extra = {}) => ({
  instanceId: 1,
  id,
  parentId: null,
  childCount: null,
  requestIds,
  linkedRequests: requestIds.length,
  requestState: state,
  ...extra
});

const known = (entries) =>
  new Map(entries.map(([iid, state]) => [requestKey(1, iid), { state, iid, instanceId: 1 }]));

test('one state stands for many requests', () => {
  assert.equal(summarizeStates([], 0), 'none');
  assert.equal(summarizeStates(['closed', 'merged'], 0), 'merged');
  assert.equal(summarizeStates(['closed', 'open', 'merged'], 1), 'open');
  assert.equal(summarizeStates(['merged'], 1), 'unknown');
  assert.equal(summarizeStates(['closed'], 0), 'closed');
});

test('known requests refine the state of a row', () => {
  const rows = [issue(1, [5], 'unknown'), issue(2, [], 'none'), issue(3, [6, 7], 'unknown')];
  const out = withKnownRequests(
    rows,
    known([
      [5, 'merged'],
      [6, 'closed']
    ])
  );
  assert.equal(out[0].requestState, 'merged');
  assert.equal(out[1], rows[1]);
  // One request of two is not known, so the row stays unknown.
  assert.equal(out[2].requestState, 'unknown');
  assert.equal(withKnownRequests(rows, known([[6, 'open']]))[2].requestState, 'open');
});

test('lists the numbers that are not known', () => {
  const rows = [issue(1, [5, 6], 'unknown'), issue(2, [6, 9], 'unknown')];
  assert.deepEqual(unresolvedIds(rows, known([[5, 'open']])).sort(), [6, 9]);
});

test('the filter values match', () => {
  assert.equal(fitsRequestFilter(issue(1, [5], 'open'), 'open'), true);
  assert.equal(fitsRequestFilter(issue(1, [5], 'merged'), 'open'), false);
  assert.equal(fitsRequestFilter(issue(1, [], 'none'), 'none'), true);
  assert.equal(fitsRequestFilter(issue(1, [5], 'unknown'), 'has'), true);
});

test('counts the sub-issues a delete leaves without a parent', () => {
  const parent = issue(1, [], 'none');
  const loaded = [
    parent,
    issue(2, [], 'none', { parentId: 1 }),
    issue(3, [], 'none', { parentId: 1 })
  ];
  assert.equal(childrenOfIssue(parent, loaded), 2);
  assert.equal(childrenOfIssue({ ...parent, childCount: 5 }, loaded), 5);
});
