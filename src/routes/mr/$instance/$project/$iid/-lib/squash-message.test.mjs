// Run with: node --test src/lib/squash-message.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildSquashMessage, cleanDescription, joinMessage, squashMark } from './squash-message.ts';

const base = { iid: 123, description: '', commits: [], body: 'description' };
const subject = (kind, title) => buildSquashMessage({ ...base, kind, title }).subject;

test('the marker follows the host', () => {
  assert.equal(squashMark('gitlab'), '!');
  assert.equal(squashMark('github'), '#');
  assert.equal(squashMark('azure'), '#');
});

test('the subject carries the request number', () => {
  assert.equal(subject('gitlab', 'Fix login'), 'Fix login (!123)');
  assert.equal(subject('github', 'Fix login'), 'Fix login (#123)');
  assert.equal(subject('azure', 'Fix login'), 'Fix login (#123)');
});

test('the number is not written twice and a draft mark goes', () => {
  assert.equal(subject('gitlab', 'Draft: Fix login (!123)'), 'Fix login (!123)');
  assert.equal(subject('github', '[WIP] Fix'), 'Fix (#123)');
  assert.equal(subject('github', 'Drafting a plan'), 'Drafting a plan (#123)');
});

test('the body is the cleaned description, the commit list or nothing', () => {
  const input = { ...base, kind: 'github', title: 'T', description: 'Why.', commits: ['a ', 'b'] };
  assert.equal(buildSquashMessage(input).body, 'Why.');
  assert.equal(buildSquashMessage({ ...input, body: 'commits' }).body, '- a\n- b');
  assert.equal(buildSquashMessage({ ...input, body: 'none' }).body, '');
});

test('no trailers are added', () => {
  const input = { ...base, kind: 'gitlab', title: 'T', description: 'Body' };
  assert.equal(joinMessage(buildSquashMessage(input)), 'T (!123)\n\nBody');
  assert.equal(joinMessage({ subject: 'T (!1)', body: '  ' }), 'T (!1)');
});

test('comments, images and checklists are stripped', () => {
  const text = [
    '<!-- Describe your change -->',
    'Adds a cache.',
    '',
    '![shot](https://x/y.png) <img src="a.png" width="3">',
    '- [ ] Tests added',
    '- [x] Docs',
    'Second line.'
  ].join('\r\n');
  assert.equal(cleanDescription(text), 'Adds a cache.\n\nSecond line.');
});

test('headings with nothing under them go, nested ones stay', () => {
  const text =
    '## Summary\nDone.\n## Screenshots\n\n## Notes\n### Detail\nText\n## Checklist\n- [ ] a';
  assert.equal(cleanDescription(text), '## Summary\nDone.\n\n## Notes\n### Detail\nText');
});
