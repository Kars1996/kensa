// Run with: node --test src/lib/command-rank.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  HALF_LIFE_MS,
  boostOf,
  bestMatch,
  decayed,
  fuzzyMatch,
  parsePrefix,
  rankItems,
  recordPick,
  scoreItem
} from './command-rank.ts';
import { pushRecent } from './recent.ts';

const NOW = Date.UTC(2026, 11, 6);
const DAY = 24 * 60 * 60 * 1000;
const item = (id, title, words) => ({ id, title, words });

test('a run of letters beats letters spread out, and a word start beats the middle', () => {
  const run = fuzzyMatch('side', 'Show sidebar');
  const spread = fuzzyMatch('sdb', 'Show sidebar');
  assert.ok(run.score > spread.score);
  assert.ok(fuzzyMatch('bar', 'Toggle sidebar').score < fuzzyMatch('bar', 'Bar chart').score);
  assert.ok(fuzzyMatch('sid', 'Sidebar').score > fuzzyMatch('sid', 'Inside').score);
});

test('letters out of order do not match, and one stray letter does not either', () => {
  assert.equal(fuzzyMatch('bsd', 'Show sidebar'), null);
  assert.equal(fuzzyMatch('z', 'Show sidebar'), null);
  assert.deepEqual(fuzzyMatch('', 'anything'), { score: 0, ranges: [] });
});

test('ranges mark the matched letters, joined when they touch', () => {
  assert.deepEqual(fuzzyMatch('side', 'Show sidebar').ranges, [[5, 9]]);
  const spread = fuzzyMatch('shb', 'Show sidebar');
  assert.ok(spread.ranges.length >= 2);
  for (const [start, end] of spread.ranges) assert.ok(end > start);
});

test('extra words match, but count less than the title', () => {
  const viaWord = bestMatch('theme', 'Appearance', ['theme', 'colour']);
  const viaTitle = bestMatch('theme', 'Switch theme', []);
  assert.ok(viaWord.score > 0);
  assert.ok(viaTitle.score > viaWord.score);
  assert.equal(bestMatch('zzz', 'Appearance', ['theme']), null);
});

test('a prefix character is split off', () => {
  assert.deepEqual(parsePrefix('> push'), { prefix: '>', rest: 'push' });
  assert.deepEqual(parsePrefix('#123'), { prefix: '#', rest: '123' });
  assert.deepEqual(parsePrefix('!7'), { prefix: '!', rest: '7' });
  assert.deepEqual(parsePrefix('@sam'), { prefix: '@', rest: 'sam' });
  assert.deepEqual(parsePrefix('?'), { prefix: '?', rest: '' });
  assert.deepEqual(parsePrefix('push'), { prefix: null, rest: 'push' });
  assert.deepEqual(parsePrefix(''), { prefix: null, rest: '' });
});

test('a pick counts once, and counts again for the prefix it was found with', () => {
  const once = recordPick({}, 'go:inbox', '', NOW);
  assert.equal(once['go:inbox'].s, 1);
  assert.equal(Object.keys(once).length, 1);
  const under = recordPick(once, 'go:inbox', '>', NOW);
  assert.equal(under['go:inbox'].s, 2);
  assert.equal(under['>|go:inbox'].s, 1);
});

test('a score halves after two weeks and a repeat pick adds to the faded score', () => {
  const entry = { s: 4, t: NOW };
  assert.equal(decayed(entry, NOW), 4);
  assert.ok(Math.abs(decayed(entry, NOW + HALF_LIFE_MS) - 2) < 1e-9);
  const later = recordPick({ a: entry }, 'a', '', NOW + HALF_LIFE_MS);
  assert.ok(Math.abs(later.a.s - 3) < 1e-9);
  assert.equal(decayed(undefined, NOW), 0);
});

test('frequency raises the boost, and the boost fades with time', () => {
  let learned = {};
  for (let i = 0; i < 5; i += 1) learned = recordPick(learned, 'many', '', NOW);
  learned = recordPick(learned, 'few', '', NOW);
  assert.ok(boostOf(learned, 'many', '', NOW) > boostOf(learned, 'few', '', NOW));
  assert.ok(boostOf(learned, 'many', '', NOW + 60 * DAY) < boostOf(learned, 'many', '', NOW));
  assert.equal(boostOf(learned, 'never', '', NOW), 0);
});

test('use under a prefix only helps under that prefix', () => {
  const learned = recordPick({}, 'x', '>', NOW);
  assert.ok(boostOf(learned, 'x', '>', NOW) > boostOf(learned, 'x', '', NOW));
  assert.equal(boostOf(learned, 'x', '#', NOW), boostOf(learned, 'x', '', NOW));
});

test('the boost is capped', () => {
  let learned = {};
  for (let i = 0; i < 5000; i += 1) learned = recordPick(learned, 'x', '>', NOW);
  assert.ok(boostOf(learned, 'x', '>', NOW) <= 60);
});

test('with no query, the items used most come first and the rest keep their order', () => {
  const items = [item('a', 'Alpha'), item('b', 'Beta'), item('c', 'Gamma'), item('d', 'Delta')];
  let learned = recordPick({}, 'c', '', NOW);
  learned = recordPick(learned, 'c', '', NOW);
  learned = recordPick(learned, 'd', '', NOW);
  const order = rankItems(items, '', learned, '', NOW).map((entry) => entry.id);
  assert.deepEqual(order, ['c', 'd', 'a', 'b']);
});

test('with no learned data the order is the given order', () => {
  const items = [item('a', 'Alpha'), item('b', 'Beta')];
  assert.deepEqual(
    rankItems(items, '', {}, '', NOW).map((entry) => entry.id),
    ['a', 'b']
  );
});

test('a query hides what does not match and puts the best match first', () => {
  const items = [item('a', 'Open settings'), item('b', 'Push branch'), item('c', 'Pull branch')];
  const order = rankItems(items, 'pus', {}, '', NOW).map((entry) => entry.id);
  assert.deepEqual(order, ['b']);
  const both = rankItems(items, 'branch', {}, '', NOW).map((entry) => entry.id);
  assert.deepEqual(both, ['b', 'c']);
});

test('a used item rises among equal matches', () => {
  const items = [item('b', 'Push branch'), item('c', 'Pull branch')];
  const learned = recordPick({}, 'c', '', NOW);
  assert.equal(rankItems(items, 'branch', learned, '', NOW)[0].id, 'c');
});

test('a clear match stays ahead of a weak match that was used often', () => {
  let learned = {};
  for (let i = 0; i < 40; i += 1) learned = recordPick(learned, 'weak', '', NOW);
  const items = [item('weak', 'Switch the sidebar and the bar'), item('exact', 'Bar')];
  assert.equal(rankItems(items, 'bar', learned, '', NOW)[0].id, 'exact');
});

test('an empty learned record scores one for every item', () => {
  assert.equal(scoreItem('', item('a', 'Alpha'), {}, '', NOW), 1);
});

test('old and weak entries are dropped, and the record stays small', () => {
  let learned = recordPick({}, 'old', '', NOW - 400 * DAY);
  learned = recordPick(learned, 'new', '', NOW);
  assert.equal(learned.old, undefined);
  assert.ok(learned.new);
  let many = {};
  for (let i = 0; i < 600; i += 1) many = recordPick(many, `id${i}`, '', NOW);
  assert.ok(Object.keys(many).length <= 300);
});

test('recent picks are newest first, once each, and capped', () => {
  assert.deepEqual(pushRecent(['a', 'b'], 'b'), ['b', 'a']);
  assert.deepEqual(pushRecent(['a', 'b'], 'c', 2), ['c', 'a']);
});
