// Run with `npm run test:graph`. Node strips the types, so no test runner is needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyLayout, layoutPage, type LayoutCommit } from './graph-layout.ts';
import { layoutWindow, type Checkpoints } from './history-window.ts';

const commit = (sha: string, ...parents: string[]): LayoutCommit => ({ sha, parents });

// Two branches that merge, then a long line: enough to cross several page edges with a live lane.
const HISTORY: LayoutCommit[] = [
  commit('m', 'a1', 'b1'),
  commit('a1', 'a2'),
  commit('b1', 'b2'),
  commit('a2', 'a3'),
  commit('b2', 'a3'),
  commit('a3', 'a4'),
  commit('a4', 'a5'),
  commit('a5')
];

const split = (commits: LayoutCommit[], size: number) => {
  const pages: LayoutCommit[][] = [];
  for (let at = 0; at < commits.length; at += size) pages.push(commits.slice(at, at + size));
  return pages;
};

test('pages laid out together equal the whole list laid out at once', () => {
  const whole = layoutPage(emptyLayout(), HISTORY).rows;
  const pages = split(HISTORY, 3);
  const window = layoutWindow(new Map(), [0, 3, 6], pages, false);
  assert.deepEqual(window.rows, whole);
  assert.equal(window.stale, false);
});

test('a window that drops its first pages keeps the same lanes and colours', () => {
  const checkpoints: Checkpoints = new Map();
  const pages = split(HISTORY, 3);
  const full = layoutWindow(checkpoints, [0, 3, 6], pages, false);
  // Page 0 is evicted. The window now starts at skip 3.
  const tail = layoutWindow(checkpoints, [3, 6], pages.slice(1), false);
  assert.deepEqual(tail.rows, full.rows.slice(3));
  assert.equal(tail.stale, false);
});

test('a checkpoint for another commit is stale, and no lanes are drawn from it', () => {
  const checkpoints: Checkpoints = new Map();
  const pages = split(HISTORY, 3);
  layoutWindow(checkpoints, [0, 3, 6], pages, false);
  // A new commit on top moves everything down, so the commit at skip 3 is another one.
  const moved = split([commit('n', 'm'), ...HISTORY], 3).slice(1);
  const window = layoutWindow(checkpoints, [3, 6], moved, false);
  assert.equal(window.stale, true);
  assert.ok(window.rows.every((row) => row === null));
});

test('a flat list has no lanes', () => {
  const window = layoutWindow(new Map(), [0], [HISTORY], true);
  assert.ok(window.rows.every((row) => row === null));
  assert.equal(window.commits.length, HISTORY.length);
});
