// Run with: node --test src/lib/host-words.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hostWords, sharedWords } from './host-words.ts';

const gitlab = { label: 'GitLab', request: 'merge request', pipeline: 'pipeline' };
const github = { label: 'GitHub', request: 'pull request', pipeline: 'workflow' };

test('leaves GitLab text as it is', () => {
  const text = 'GitLab could not merge this merge request. Pipeline failed.';
  assert.equal(hostWords(text, gitlab), text);
});

test('swaps in the words of another host and keeps the case', () => {
  assert.equal(
    hostWords('Merge request: GitLab says the pipeline passed. Pipeline', github),
    'Pull request: GitHub says the workflow passed. Workflow'
  );
});

test('shared words follow the one host, or stay neutral', () => {
  const hosts = { gitlab, github };
  assert.equal(sharedWords(['gitlab', 'gitlab'], hosts), gitlab);
  assert.equal(sharedWords(['gitlab', 'github'], hosts).request, 'pull or merge request');
  assert.equal(sharedWords([], hosts).label, 'your host');
});
