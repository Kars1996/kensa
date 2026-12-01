// Run with: node --test src/lib/issue-kind.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { kindFor, kindLevel, suggestKind } from './issue-kind.ts';

const AZURE = ['Bug', 'Task', 'User Story', 'Epic', 'Feature'];
const SCRUM = ['Bug', 'Task', 'Product Backlog Item'];

test('words of a defect point at a bug', () => {
  assert.equal(suggestKind('Fix flaky checkout test', '', AZURE), 'Bug');
  assert.equal(suggestKind('App crashes on launch', '', AZURE), 'Bug');
  assert.equal(suggestKind('Regression in the date picker', '', AZURE), 'Bug');
  assert.equal(suggestKind('Spinner is broken', '', AZURE), 'Bug');
});

test('epic and initiative win over everything', () => {
  assert.equal(suggestKind('Epic: fix the onboarding', '', AZURE), 'Epic');
  assert.equal(suggestKind('Q3 initiative for billing', '', AZURE), 'Epic');
});

test('chores point at a task', () => {
  assert.equal(suggestKind('Refactor the export job', '', AZURE), 'Task');
  assert.equal(suggestKind('Update the screenshots', '', AZURE), 'Task');
});

test('add and support point at a feature, in the words of the project', () => {
  assert.equal(suggestKind('Add SSO sign-in', '', AZURE), 'Feature');
  assert.equal(suggestKind('Support CSV import', '', ['Bug', 'Task', 'User Story']), 'User Story');
  assert.equal(suggestKind('Add SSO sign-in', '', SCRUM), 'Product Backlog Item');
});

test('a kind the project does not have is never suggested', () => {
  assert.equal(suggestKind('Q3 initiative', '', ['Bug', 'Task']), null);
  assert.equal(suggestKind('Add SSO sign-in', '', ['Bug']), null);
});

test('the title counts first, the description only when the title says nothing', () => {
  assert.equal(suggestKind('Checkout', 'It crashes when the cart is empty', AZURE), 'Bug');
  assert.equal(suggestKind('Add export', 'It crashes today', AZURE), 'Feature');
  assert.equal(suggestKind('Checkout', 'Plain text', AZURE), null);
});

test('words inside other words do not count', () => {
  assert.equal(suggestKind('Prefix handling', '', AZURE), null);
  assert.equal(suggestKind('Address book', '', AZURE), null);
});

test('kindFor reads host spelling in any case', () => {
  assert.equal(kindFor('bug', ['BUG', 'Task']), 'BUG');
});

test('kind levels order a tree from epic to task', () => {
  assert.deepEqual(
    ['Epic', 'Feature', 'User Story', 'Task', 'Bug'].map(kindLevel),
    [0, 1, 2, 3, 3]
  );
});
