// Run with: node --test src/lib/work-flow-model.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  chipText,
  cloneUrlFor,
  hostOfBase,
  startedState,
  workOptionsFrom
} from './work-flow-model.ts';

test('clone addresses follow the host kind', () => {
  assert.equal(
    cloneUrlFor('github', 'https://github.com', 'Kars1996/kensa'),
    'https://github.com/Kars1996/kensa.git'
  );
  assert.equal(
    cloneUrlFor('gitlab', 'https://git.example.com', 'group/sub/repo'),
    'https://git.example.com/group/sub/repo.git'
  );
  assert.equal(
    cloneUrlFor('azure', 'https://dev.azure.com/contoso', 'Shop Front/web'),
    'https://dev.azure.com/contoso/Shop%20Front/_git/web'
  );
  // One name stands for a project and a repository with the same name.
  assert.equal(
    cloneUrlFor('azure', 'https://dev.azure.com/contoso', 'Shop'),
    'https://dev.azure.com/contoso/Shop/_git/Shop'
  );
});

test('the host is read from the base address', () => {
  assert.equal(hostOfBase('https://dev.azure.com/contoso'), 'dev.azure.com');
  assert.equal(hostOfBase('https://git.example.com:8443'), 'git.example.com:8443');
  assert.equal(hostOfBase('not a url'), '');
});

test('the in-progress state is the started one that says so', () => {
  const states = [
    { name: 'New', category: 'todo' },
    { name: 'Resolved', category: 'started' },
    { name: 'Active', category: 'started' },
    { name: 'Closed', category: 'done' }
  ];
  assert.equal(startedState(states), 'Active');
  assert.equal(startedState([{ name: 'Doing it', category: 'started' }]), 'Doing it');
  assert.equal(startedState([{ name: 'New', category: 'todo' }]), null);
  assert.equal(
    startedState([
      { name: 'Review', category: 'started' },
      { name: 'Build', category: 'started' }
    ]),
    'Review'
  );
});

test('a chip is the mark and a short title', () => {
  assert.equal(chipText('!12', 'Short'), '!12 Short');
  assert.equal(
    chipText('!12', 'A very long title that does not fit in a chip at all', 20),
    '!12 A very long title t…'
  );
});

test('options for the core come from the settings, and a choice overrides the policy', () => {
  const settings = { checkoutMethod: 'worktree', worktreeFolder: '  C:/trees ', workDirty: 'ask' };
  assert.deepEqual(workOptionsFrom(settings, 'msg'), {
    method: 'worktree',
    worktreeFolder: 'C:/trees',
    dirty: 'ask',
    stashMessage: 'msg'
  });
  assert.equal(
    workOptionsFrom({ ...settings, checkoutMethod: 'switch' }, 'm', 'stash').dirty,
    'stash'
  );
  assert.equal(workOptionsFrom({ ...settings, checkoutMethod: 'switch' }, 'm').method, 'switch');
});
