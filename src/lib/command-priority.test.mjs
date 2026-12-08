// Run with: node --test src/lib/command-priority.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DEFAULT_PRIORITY,
  PIN_BASE,
  isHidden,
  moveGroup,
  orderGroups,
  priorityScore,
  rankEntries,
  toggleMark
} from './command-priority.ts';
import { recordPick } from './command-rank.ts';

const NOW = Date.UTC(2026, 11, 6);
const entry = (id, group, title, words) => ({ id, group, title, words });
const config = (patch) => ({ ...DEFAULT_PRIORITY, ...patch });
const IDS = ['this', 'goTo', 'requests', 'actions'];

test('groups keep their default order, and the chosen order beats it', () => {
  assert.deepEqual(orderGroups(IDS, DEFAULT_PRIORITY), IDS);
  assert.deepEqual(orderGroups(IDS, config({ order: ['actions', 'goTo'] })), [
    'actions',
    'goTo',
    'this',
    'requests'
  ]);
});

test('priority tiers move a group, and hidden groups go last', () => {
  const groups = { actions: 'highest', goTo: 'low', this: 'hidden' };
  assert.deepEqual(orderGroups(IDS, config({ groups })), ['actions', 'requests', 'goTo', 'this']);
  // The order is kept inside a tier.
  assert.deepEqual(orderGroups(IDS, config({ groups: { requests: 'high', goTo: 'high' } })), [
    'goTo',
    'requests',
    'this',
    'actions'
  ]);
});

test('moveGroup swaps with a neighbour and stops at the ends', () => {
  assert.deepEqual(moveGroup(IDS, DEFAULT_PRIORITY, 'goTo', -1), [
    'goTo',
    'this',
    'requests',
    'actions'
  ]);
  assert.deepEqual(moveGroup(IDS, DEFAULT_PRIORITY, 'this', -1), IDS);
  assert.deepEqual(moveGroup(IDS, DEFAULT_PRIORITY, 'actions', 1), IDS);
});

test('with no query each group is ordered, and a group priority does not change a score', () => {
  const list = [entry('a', 'actions', 'Run'), entry('g', 'goTo', 'Inbox')];
  assert.deepEqual(
    rankEntries(list, '', config({ groups: { actions: 'highest' } }), {}, '', NOW).map((e) => e.id),
    ['a', 'g']
  );
  assert.equal(
    priorityScore('', list[0], config({ groups: { actions: 'highest' } }), {}, '', NOW),
    priorityScore('', list[0], DEFAULT_PRIORITY, {}, '', NOW)
  );
});

test('typing: the group priority multiplies the score', () => {
  const item = entry('a', 'actions', 'Toggle sidebar');
  const normal = priorityScore('side', item, DEFAULT_PRIORITY, {}, '', NOW);
  const high = priorityScore('side', item, config({ groups: { actions: 'high' } }), {}, '', NOW);
  const low = priorityScore('side', item, config({ groups: { actions: 'low' } }), {}, '', NOW);
  assert.ok(normal > 0);
  assert.equal(high, normal * 1.4);
  assert.equal(low, normal * 0.6);
  assert.equal(
    priorityScore('side', item, config({ groups: { actions: 'highest' } }), {}, '', NOW),
    normal * 2
  );
});

test('typing: a higher priority group can beat a slightly better match', () => {
  const list = [entry('a', 'actions', 'Open the inbox'), entry('g', 'goTo', 'Inbox')];
  assert.equal(rankEntries(list, 'inbox', DEFAULT_PRIORITY, {}, '', NOW)[0].id, 'g');
  const first = rankEntries(
    list,
    'inbox',
    config({ groups: { actions: 'highest' } }),
    {},
    '',
    NOW
  )[0];
  assert.equal(first.id, 'a');
});

test('typing: a text that does not match scores zero whatever the priority', () => {
  const item = entry('a', 'actions', 'Toggle sidebar');
  assert.equal(
    priorityScore('zzz', item, config({ groups: { actions: 'highest' } }), {}, '', NOW),
    0
  );
});

test('a pinned item sorts first in its group with no query, and a lowered one last', () => {
  const list = [
    entry('a', 'goTo', 'Alpha'),
    entry('b', 'goTo', 'Beta'),
    entry('c', 'goTo', 'Gamma')
  ];
  const items = { c: { mark: 'pin', title: 'Gamma' }, a: { mark: 'lower', title: 'Alpha' } };
  const learned = recordPick({}, 'b', '', NOW);
  const ranked = rankEntries(list, '', config({ items }), learned, '', NOW).map((e) => e.id);
  assert.deepEqual(ranked, ['c', 'b', 'a']);
  assert.ok(priorityScore('', list[2], config({ items }), {}, '', NOW) >= PIN_BASE);
});

test('a boosted item beats a plain one with no query, even with less use', () => {
  const list = [entry('a', 'goTo', 'Alpha'), entry('b', 'goTo', 'Beta')];
  const items = { b: { mark: 'boost', title: 'Beta' } };
  assert.equal(rankEntries(list, '', config({ items }), {}, '', NOW)[0].id, 'b');
});

test('hidden items and groups are dropped unless asked for by exact name or prefix', () => {
  const list = [entry('a', 'actions', 'Toggle sidebar'), entry('g', 'goTo', 'Inbox')];
  const items = { a: { mark: 'hide', title: 'Toggle sidebar' } };
  const cfg = config({ items, groups: { goTo: 'hidden' } });
  assert.deepEqual(rankEntries(list, '', cfg, {}, '', NOW), []);
  assert.deepEqual(rankEntries(list, 'side', cfg, {}, '', NOW), []);
  assert.deepEqual(
    rankEntries(list, 'toggle sidebar', cfg, {}, '', NOW).map((e) => e.id),
    ['a']
  );
  assert.deepEqual(
    rankEntries(list, 'INBOX ', cfg, {}, '', NOW).map((e) => e.id),
    ['g']
  );
  assert.equal(rankEntries(list, 'side', cfg, {}, '>', NOW).length, 1);
  assert.equal(isHidden(list[0], DEFAULT_PRIORITY, '', ''), false);
});

test('learned use still lifts an item, inside the multipliers', () => {
  const list = [entry('a', 'actions', 'Open one'), entry('b', 'actions', 'Open two')];
  const learned = recordPick(recordPick({}, 'b', '', NOW), 'b', '', NOW);
  assert.equal(rankEntries(list, 'open', DEFAULT_PRIORITY, learned, '', NOW)[0].id, 'b');
  assert.equal(rankEntries(list, '', DEFAULT_PRIORITY, learned, '', NOW)[0].id, 'b');
  const cfg = config({ groups: { actions: 'high' } });
  assert.ok(
    priorityScore('open', list[1], cfg, learned, '', NOW) >
      priorityScore('open', list[1], cfg, {}, '', NOW)
  );
});

test('toggleMark sets a mark, replaces it, and clears it with the same mark', () => {
  const pinned = toggleMark(DEFAULT_PRIORITY, 'x', 'Item X', 'pin');
  assert.deepEqual(pinned.items.x, { mark: 'pin', title: 'Item X' });
  assert.equal(toggleMark(pinned, 'x', 'Item X', 'hide').items.x.mark, 'hide');
  assert.deepEqual(toggleMark(pinned, 'x', 'Item X', 'pin').items, {});
});
