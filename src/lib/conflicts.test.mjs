// Run with: node --test src/lib/conflicts.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  composeResult,
  contextAround,
  markerCount,
  toLines,
  unresolvedCount
} from './conflicts.ts';

const segments = [
  { type: 'text', lines: ['a\n', 'b\n'] },
  {
    type: 'conflict',
    id: 1,
    source: ['mine\n'],
    target: ['theirs\n'],
    base: ['old\n'],
    sourceLabel: 'HEAD',
    targetLabel: 'main',
    startLine: 3
  },
  { type: 'text', lines: ['z\n'] }
];

test('an open conflict is written back with its markers', () => {
  const text = composeResult(segments, {});
  assert.equal(
    text,
    'a\nb\n<<<<<<< HEAD\nmine\n||||||| base\nold\n=======\ntheirs\n>>>>>>> main\nz\n'
  );
  assert.equal(markerCount(text), 1);
  assert.equal(unresolvedCount(segments, {}), 1);
});

test('each choice puts its lines in the file', () => {
  assert.equal(composeResult(segments, { 1: { choice: 'source' } }), 'a\nb\nmine\nz\n');
  assert.equal(composeResult(segments, { 1: { choice: 'target' } }), 'a\nb\ntheirs\nz\n');
  assert.equal(composeResult(segments, { 1: { choice: 'both' } }), 'a\nb\nmine\ntheirs\nz\n');
  assert.equal(
    composeResult(segments, { 1: { choice: 'custom', text: 'mix\n' } }),
    'a\nb\nmix\nz\n'
  );
  assert.equal(unresolvedCount(segments, { 1: { choice: 'source' } }), 0);
});

test('keeping both starts the second side on its own line', () => {
  const open = [{ ...segments[1], source: ['mine'] }];
  assert.equal(composeResult(open, { 1: { choice: 'both' } }), 'mine\ntheirs\n');
});

test('markers in prose are not conflicts unless both ends are there', () => {
  assert.equal(markerCount('a\n=======\nb\n'), 0);
  assert.equal(markerCount('<<<<<<< x\nhalf'), 0);
});

test('lines keep their endings', () => {
  assert.deepEqual(toLines('a\r\nb\nc'), ['a\r\n', 'b\n', 'c']);
  assert.deepEqual(toLines(''), []);
});

test('the context around a conflict is cut to the radius', () => {
  const long = [
    { type: 'text', lines: Array.from({ length: 30 }, (_, index) => `l${index}\n`) },
    segments[1],
    { type: 'text', lines: ['x\n'] }
  ];
  const context = contextAround(long, 1, 20);
  assert.equal(context.before.length, 20);
  assert.equal(context.before[0], 'l10');
  assert.deepEqual(context.after, ['x']);
});
