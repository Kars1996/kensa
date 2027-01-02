import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isOnHost } from './host-address.ts';

test('only the host itself counts, not a longer name that starts the same', () => {
  const base = 'https://git.example.com';
  assert.equal(isOnHost('https://git.example.com/a/b.png', base), true);
  assert.equal(isOnHost('/uploads/a.png', base), true);
  assert.equal(isOnHost('https://git.example.com.evil.net/a.png', base), false);
  assert.equal(isOnHost('https://git.example.com@evil.net/a.png', base), false);
  assert.equal(isOnHost('//evil.net/a.png', base), false);
  assert.equal(isOnHost('https://git.example.com/a.png', ''), false);
});
