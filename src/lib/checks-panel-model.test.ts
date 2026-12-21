import assert from 'node:assert/strict';
import { test } from 'node:test';

import { showChecksPanel } from './checks-panel-model.ts';

const quiet = {
  when: 'hooks' as const,
  failed: false,
  hooksConfigured: false,
  output: 'To origin'
};

test('a plain push stays hidden when only hook runs should show', () => {
  assert.equal(showChecksPanel(quiet), false);
});

test('configured hooks or hook output show the panel', () => {
  assert.equal(showChecksPanel({ ...quiet, hooksConfigured: true }), true);
  assert.equal(showChecksPanel({ ...quiet, output: '[STARTED] eslint' }), true);
});

test('a failure and the always choice show the panel', () => {
  assert.equal(showChecksPanel({ ...quiet, failed: true }), true);
  assert.equal(showChecksPanel({ ...quiet, when: 'always' }), true);
});
