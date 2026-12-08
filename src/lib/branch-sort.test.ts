// Run with `npm run test:graph`. Node strips the types, so no test runner is needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { arrangeBranches } from '../routes/local/$repo/-components/branch-sort.ts';
import type { BranchStat } from './bindings.gen.ts';

const make = (name: string, patch: Partial<BranchStat>): BranchStat => ({
  name,
  fullRef: `refs/heads/${name}`,
  tip: name,
  current: false,
  remote: false,
  base: 'refs/heads/main',
  ahead: 0,
  behind: 0,
  files: 0,
  added: 0,
  removed: 0,
  lastCommitAt: 0,
  lastAuthor: 'Ada',
  merged: false,
  ...patch
});

const branches = [
  make('old', { lastCommitAt: 10, ahead: 5, added: 1, merged: false }),
  make('new', { lastCommitAt: 30, ahead: 1, added: 2, removed: 2 }),
  make('done', { lastCommitAt: 20, ahead: 0, merged: true }),
  make('origin/x', { lastCommitAt: 40, remote: true, ahead: 9 })
];

test('arrangeBranches sorts by recent, most changes and most ahead', () => {
  const base = { hideMerged: false, hideRemote: false };
  const names = arrangeBranches(branches, { ...base, sort: 'recent' }).map((b) => b.name);
  assert.deepEqual(names, ['origin/x', 'new', 'done', 'old']);
  assert.equal(arrangeBranches(branches, { ...base, sort: 'changes' })[0]?.name, 'new');
  assert.equal(arrangeBranches(branches, { ...base, sort: 'ahead' })[0]?.name, 'origin/x');
});

test('arrangeBranches hides merged and remote-tracking branches', () => {
  const shown = arrangeBranches(branches, { sort: 'recent', hideMerged: true, hideRemote: true });
  assert.deepEqual(
    shown.map((b) => b.name),
    ['new', 'old']
  );
});
