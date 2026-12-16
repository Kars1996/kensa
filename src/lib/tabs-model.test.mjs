// Run with: node --test src/lib/tabs-model.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  MAX_TABS,
  closeOthers,
  closeTab,
  closeToRight,
  moveTab,
  normaliseTabs,
  nthTab,
  openTab,
  parseTabPath,
  stepTab,
  togglePin
} from './tabs-model.ts';

const entry = (id, title = '') => ({
  key: `request:1:1:${id}`,
  kind: 'request',
  path: `/mr/1/1/${id}`,
  title
});
const build = (...ids) => ids.reduce((tabs, id) => openTab(tabs, entry(id, `T${id}`)), []);
const keys = (tabs) => tabs.map((tab) => tab.key.split(':').pop());

test('addresses map to one tab per entity, sub pages included', () => {
  assert.equal(parseTabPath('/mr/1/2/3/changes').key, 'request:1:2:3');
  assert.equal(parseTabPath('/mr/1/2/3').base, '/mr/1/2/3');
  assert.equal(parseTabPath('/issues/4/99').key, 'issue:4:99');
  assert.equal(parseTabPath('/local/7/history').key, 'repo:7');
  assert.equal(parseTabPath('/inbox').key, 'page:inbox');
  assert.equal(parseTabPath('/inbox/1:2:3').base, '/inbox');
  assert.equal(parseTabPath('/issues').key, 'page:issues');
  assert.equal(parseTabPath('/todos').kind, 'page');
  assert.equal(parseTabPath('/'), null);
  assert.equal(parseTabPath('/settings/general'), null);
});

test('a new tab opens after the given one, an old tab is updated in place', () => {
  let tabs = build(1, 2, 3);
  tabs = openTab(tabs, entry(4, 'T4'), 'request:1:1:1');
  assert.deepEqual(keys(tabs), ['1', '4', '2', '3']);
  const moved = openTab(tabs, { ...entry(2), path: '/mr/1/1/2/changes' });
  assert.equal(moved[2].path, '/mr/1/1/2/changes');
  assert.equal(moved[2].title, 'T2');
  assert.equal(moved.length, 4);
});

test('opening the same address again returns the same list', () => {
  const tabs = build(1, 2);
  assert.equal(openTab(tabs, entry(1, 'T1')), tabs);
});

test('a new tab never lands inside the pinned group', () => {
  let tabs = build(1, 2, 3);
  tabs = togglePin(tabs, 'request:1:1:2');
  tabs = openTab(tabs, entry(4), 'request:1:1:2');
  assert.deepEqual(keys(tabs), ['2', '4', '1', '3']);
});

test('closing a tab shows its right neighbour, else its left, else nothing', () => {
  const tabs = build(1, 2, 3);
  assert.equal(closeTab(tabs, 'request:1:1:2').next.key, 'request:1:1:3');
  assert.equal(closeTab(tabs, 'request:1:1:3').next.key, 'request:1:1:2');
  const single = build(1);
  assert.equal(closeTab(single, 'request:1:1:1').next, null);
  assert.equal(closeTab(tabs, 'missing').tabs, tabs);
});

test('close others and close to the right keep pinned tabs', () => {
  let tabs = build(1, 2, 3, 4);
  tabs = togglePin(tabs, 'request:1:1:4');
  assert.deepEqual(keys(closeOthers(tabs, 'request:1:1:2')), ['4', '2']);
  assert.deepEqual(keys(closeToRight(tabs, 'request:1:1:2')), ['4', '1', '2']);
});

test('pinning moves a tab to the pinned group, unpinning to the loose group', () => {
  let tabs = build(1, 2, 3);
  tabs = togglePin(tabs, 'request:1:1:3');
  assert.deepEqual(keys(tabs), ['3', '1', '2']);
  tabs = togglePin(tabs, 'request:1:1:1');
  assert.deepEqual(keys(tabs), ['3', '1', '2']);
  tabs = togglePin(tabs, 'request:1:1:3');
  assert.deepEqual(keys(tabs), ['1', '3', '2']);
});

test('moving swaps places inside a group and refuses to cross groups', () => {
  let tabs = build(1, 2, 3, 4);
  tabs = togglePin(tabs, 'request:1:1:1');
  assert.deepEqual(keys(moveTab(tabs, 'request:1:1:4', 'request:1:1:2')), ['1', '4', '2', '3']);
  assert.equal(moveTab(tabs, 'request:1:1:4', 'request:1:1:1'), tabs);
  assert.equal(moveTab(tabs, 'request:1:1:2', 'request:1:1:2'), tabs);
});

test('stepping wraps round and starts at an end when no tab is in view', () => {
  const tabs = build(1, 2, 3);
  assert.equal(stepTab(tabs, 'request:1:1:3', 1).key, 'request:1:1:1');
  assert.equal(stepTab(tabs, 'request:1:1:1', -1).key, 'request:1:1:3');
  assert.equal(stepTab(tabs, null, 1).key, 'request:1:1:1');
  assert.equal(stepTab(tabs, null, -1).key, 'request:1:1:3');
  assert.equal(stepTab([], null, 1), null);
});

test('number keys pick that tab, and 9 picks the last', () => {
  const tabs = build(1, 2, 3);
  assert.equal(nthTab(tabs, 2).key, 'request:1:1:2');
  assert.equal(nthTab(tabs, 5), null);
  assert.equal(nthTab(tabs, 9).key, 'request:1:1:3');
  assert.equal(nthTab([], 1), null);
});

test('a title is kept when the new one is empty', () => {
  const tabs = build(1);
  assert.equal(openTab(tabs, entry(1, ''))[0].title, 'T1');
  assert.equal(openTab(tabs, entry(1, 'New'))[0].title, 'New');
});

test('too many tabs drop the oldest loose ones, never the pinned or the new one', () => {
  let tabs = [];
  for (let id = 1; id <= MAX_TABS; id += 1) tabs = openTab(tabs, entry(id));
  tabs = togglePin(tabs, 'request:1:1:1');
  tabs = openTab(tabs, entry(1000));
  assert.equal(tabs.length, MAX_TABS);
  assert.ok(tabs.some((tab) => tab.key === 'request:1:1:1'));
  assert.ok(tabs.some((tab) => tab.key === 'request:1:1:1000'));
  assert.ok(!tabs.some((tab) => tab.key === 'request:1:1:2'));
});

test('saved tabs that do not fit are dropped', () => {
  const good = { key: 'repo:1', kind: 'repo', path: '/local/1/changes', title: 'a', pinned: true };
  const saved = [
    { ...good, pinned: false, key: 'repo:2', path: '/local/2' },
    good,
    good,
    { ...good, key: 'x', kind: 'nope' },
    { ...good, key: 'y', path: 'no-slash' },
    null,
    7
  ];
  const tabs = normaliseTabs(saved);
  assert.deepEqual(
    tabs.map((tab) => tab.key),
    ['repo:1', 'repo:2']
  );
  assert.deepEqual(normaliseTabs('x'), []);
});
