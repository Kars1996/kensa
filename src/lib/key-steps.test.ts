import assert from 'node:assert/strict';
import { test } from 'node:test';

import { keysClash, pressKey, stepsOf } from './key-steps.ts';

const bindings = [
  { id: 'host', keys: 'o>g' },
  { id: 'inbox', keys: 'g>r' },
  { id: 'single', keys: 'mod+j' }
];

test('steps split on the separator and keep a real > key', () => {
  assert.deepEqual(stepsOf('g>i'), ['g', 'i']);
  assert.deepEqual(stepsOf('shift+>'), ['shift+>']);
});

test('a first press waits, and the second runs the action', () => {
  assert.deepEqual(pressKey(bindings, null, 'o'), { wait: 'o' });
  assert.deepEqual(pressKey(bindings, 'o', 'g'), { run: 'host' });
  assert.deepEqual(pressKey(bindings, null, 'mod+j'), { run: 'single' });
});

test('a press that fits nothing is left alone, and a new first press starts again', () => {
  assert.equal(pressKey(bindings, 'o', 'j'), null);
  assert.equal(pressKey(bindings, null, 'r'), null);
  assert.deepEqual(pressKey(bindings, 'g', 'o'), { wait: 'o' });
});

test('a single key clashes with every sequence it starts', () => {
  assert.equal(keysClash('g', 'g>i'), true);
  assert.equal(keysClash('g>r', 'g>i'), false);
  assert.equal(keysClash('g>i', 'g>i'), true);
  assert.equal(keysClash('i', 'g>i'), false);
});
