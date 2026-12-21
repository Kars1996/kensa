// Run with: node --test src/lib/notification-target.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { notificationExtra, notificationTarget } from './notification-target.ts';

test('a notification carries its request and reads it back', () => {
  const ids = { instanceId: 2, projectId: 40, iid: 7 };
  assert.deepEqual(notificationTarget(notificationExtra(ids)), ids);
});

test('extras that point nowhere give no target', () => {
  assert.equal(notificationTarget(undefined), null);
  assert.equal(notificationTarget({}), null);
  assert.equal(notificationTarget({ mr: { instanceId: '2', projectId: 40, iid: 7 } }), null);
  assert.equal(notificationTarget({ mr: { instanceId: 2, projectId: 40, iid: 0 } }), null);
});
