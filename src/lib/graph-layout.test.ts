// Run with `npm run test:graph`. Node strips the types, so no test runner is needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  emptyLayout,
  layoutPage,
  maxLanes,
  type LayoutCommit,
  type LayoutRow
} from './graph-layout.ts';

const commit = (sha: string, ...parents: string[]): LayoutCommit => ({ sha, parents });
const lay = (commits: LayoutCommit[]) => layoutPage(emptyLayout(), commits).rows;
const lanes = (rows: LayoutRow[]) => rows.map((row) => row.lane);

test('a straight line stays in one lane with one colour', () => {
  const rows = lay([commit('c', 'b'), commit('b', 'a'), commit('a')]);
  assert.deepEqual(lanes(rows), [0, 0, 0]);
  assert.equal(new Set(rows.map((row) => row.color)).size, 1);
  assert.equal(maxLanes(rows), 1);
});

test('a merge opens a lane for its second parent and closes it at the branch point', () => {
  // m merges b (first parent) and f. Both descend from a.
  const rows = lay([commit('m', 'b', 'f'), commit('f', 'a'), commit('b', 'a'), commit('a')]);
  assert.deepEqual(lanes(rows), [0, 1, 0, 0]);
  assert.equal(rows[0].merge, true);
  // The merge edge to lane 1 carries the colour of the branch it merges.
  const mergeEdge = rows[0].edges.find((edge) => edge.kind === 'bottom' && edge.to === 1)!;
  assert.equal(mergeEdge.color, rows[1].color);
  assert.notEqual(rows[0].color, rows[1].color);
  // At the branch point the side line bends into the main lane in its own colour.
  const join = rows[3].edges.find((edge) => edge.kind === 'top' && edge.from === 1)!;
  assert.equal(join.to, 0);
  assert.equal(join.color, rows[1].color);
  // After the branch closes the graph is one lane wide again.
  assert.equal(rows[3].laneCount, 2);
});

test('a branch keeps its lane and colour down the history', () => {
  const rows = lay([
    commit('m2', 'm1', 'f2'),
    commit('f2', 'f1'),
    commit('m1', 'm0'),
    commit('f1', 'm0'),
    commit('m0')
  ]);
  const feature = [rows[1], rows[3]];
  assert.equal(feature[0].lane, feature[1].lane);
  assert.equal(feature[0].color, feature[1].color);
});

test('an octopus merge fans out one colour per parent', () => {
  const rows = lay([
    commit('o', 'a', 'b', 'c'),
    commit('b', 'r'),
    commit('c', 'r'),
    commit('a', 'r'),
    commit('r')
  ]);
  const bottoms = rows[0].edges.filter((edge) => edge.kind === 'bottom');
  assert.deepEqual(
    bottoms.map((edge) => edge.to),
    [0, 1, 2]
  );
  assert.equal(new Set(bottoms.map((edge) => edge.color)).size, 3);
  assert.deepEqual(lanes(rows.slice(1, 4)), [1, 2, 0]);
});

test('a freed lane is reused by the next branch tip', () => {
  const rows = lay([
    commit('m1', 'a1', 'x1'),
    commit('x1', 'a1'),
    commit('a1', 'a0', 'y1'),
    commit('y1', 'a0'),
    commit('a0')
  ]);
  // x1 sat in lane 1 and ended. y1 opens in lane 1 again, not lane 2.
  assert.equal(rows[1].lane, 1);
  assert.equal(rows[3].lane, 1);
  assert.equal(maxLanes(rows), 2);
});

test('live lanes never share a colour while the palette has a free one', () => {
  const rows = lay([
    commit('t1', 'r'),
    commit('t2', 'r'),
    commit('t3', 'r'),
    commit('t4', 'r'),
    commit('r')
  ]);
  const colors = rows.slice(0, 4).map((row) => row.color);
  assert.equal(new Set(colors).size, 4);
});

test('a long-lived lane keeps passing through the rows between', () => {
  const rows = lay([
    commit('m', 'a', 'rel'),
    commit('a', 'b'),
    commit('b', 'c'),
    commit('c', 'd'),
    commit('rel', 'd'),
    commit('d')
  ]);
  for (const row of rows.slice(1, 4)) {
    assert.ok(row.edges.some((edge) => edge.kind === 'pass' && edge.from === 1));
  }
});

test('a page in pieces gives the same rows as the whole history', () => {
  const history = [
    commit('m3', 'm2', 'f3'),
    commit('f3', 'f2'),
    commit('m2', 'm1', 'g2'),
    commit('f2', 'f1'),
    commit('g2', 'g1'),
    commit('m1', 'm0'),
    commit('f1', 'm0'),
    commit('g1', 'm0'),
    commit('m0')
  ];
  const whole = lay(history);
  for (const size of [1, 2, 3, 4]) {
    let state = emptyLayout();
    const rows: LayoutRow[] = [];
    for (let at = 0; at < history.length; at += size) {
      const page = layoutPage(state, history.slice(at, at + size));
      state = page.state;
      rows.push(...page.rows);
    }
    assert.deepEqual(rows, whole, `page size ${size}`);
  }
});

test('layout does not change the state it starts from', () => {
  const first = layoutPage(emptyLayout(), [commit('m', 'a', 'b')]);
  const copy = JSON.stringify(first.state);
  layoutPage(first.state, [commit('b', 'a'), commit('a')]);
  assert.equal(JSON.stringify(first.state), copy);
});

test('a root commit ends its lane', () => {
  const rows = lay([commit('b', 'a'), commit('x'), commit('a')]);
  assert.deepEqual(lanes(rows), [0, 1, 0]);
  assert.equal(
    rows[1].edges.some((edge) => edge.kind === 'bottom'),
    false
  );
});
