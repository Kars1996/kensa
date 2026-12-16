// Run with: node --test src/lib/load-error.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { classifyFailure, failureDetails, statusIn } from './load-error.ts';

test('finds the HTTP status a reason names', () => {
  assert.equal(statusIn('GitLab did not find that (HTTP 404). Check the address.'), 404);
  assert.equal(statusIn('GitLab answered with 502 Bad Gateway.'), 502);
  assert.equal(statusIn('Could not reach GitHub. Check your network.'), null);
});

test('sorts a reason into a kind', () => {
  assert.equal(classifyFailure('rejected (HTTP 401).', 'unauthorized').kind, 'unauthorized');
  assert.equal(classifyFailure('not found: that repository.', 'notFound').kind, 'notFound');
  assert.equal(
    classifyFailure(
      'GitHub sent an answer for repos/a/b/pulls/1 that Kensa could not read: x',
      'network'
    ).kind,
    'unreadable'
  );
  assert.equal(
    classifyFailure('Could not reach GitHub. Check your network.', 'network').kind,
    'network'
  );
  assert.equal(classifyFailure('Something else', 'network').kind, 'other');
});

test('the details hold what failed and nothing private', () => {
  const failure = classifyFailure('GitLab answered with 502 Bad Gateway.', 'network');
  const text = failureDetails({
    failure,
    host: 'GitLab',
    address: 'gitlab.example',
    request: 'project 3, !12',
    webUrl: null
  });
  assert.match(text, /HTTP status: 502/);
  assert.match(text, /Host: GitLab \(gitlab.example\)/);
  assert.doesNotMatch(text, /Web address/);
});
