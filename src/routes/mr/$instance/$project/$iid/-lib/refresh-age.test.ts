// Run with `npm run test:graph`. Node strips the types, so no test runner is needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { refreshAge } from './refresh-age.ts';

const NOW = 1_000_000_000;

test('the first minute reads just now', () => {
  assert.equal(refreshAge(NOW, NOW), 'just now');
  assert.equal(refreshAge(NOW - 59_000, NOW), 'just now');
  assert.equal(refreshAge(NOW + 5_000, NOW), 'just now');
});

test('later it reads minutes, hours and days', () => {
  assert.equal(refreshAge(NOW - 60_000, NOW), '1m ago');
  assert.equal(refreshAge(NOW - 125_000, NOW), '2m ago');
  assert.equal(refreshAge(NOW - 59 * 60_000, NOW), '59m ago');
  assert.equal(refreshAge(NOW - 3_600_000, NOW), '1h ago');
  assert.equal(refreshAge(NOW - 5 * 3_600_000, NOW), '5h ago');
  assert.equal(refreshAge(NOW - 86_400_000, NOW), '1d ago');
});
