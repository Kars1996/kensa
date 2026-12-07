// Run with: node --test src/lib/agent-prompt-model.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildAgentPrompt, byPlace, codeAt, placeOf, promptParts } from './agent-prompt-model.ts';

const words = {
  request: 'Merge request',
  branches: (s, t) => `Branch: ${s} into ${t}`,
  link: 'Link',
  threads: 'Review threads',
  drafts: 'My drafts',
  draftTag: 'draft',
  replyTag: 'reply',
  resolvedTag: 'resolved',
  general: 'General comment',
  wholeFile: 'whole file',
  oldSide: 'removed line',
  lines: (a, b) => `lines ${a} to ${b}`,
  line: (n) => `line ${n}`,
  codeMissing: 'Code not available.',
  none: 'None.'
};
const options = { header: 'HEAD', footer: 'FOOT', includeResolved: false, includeDrafts: true };
const place = (path, line, startLine = null, side = 'new') => ({ path, line, startLine, side });
const thread = (path, line, body, extra = {}) => ({
  ...place(path, line, extra.startLine ?? null, extra.side ?? 'new'),
  resolved: extra.resolved ?? false,
  notes: [{ author: 'Ann', body }, ...(extra.replies ?? [])],
  code: extra.code === undefined ? ['const a = 1;'] : extra.code
});
const facts = (threads, drafts = []) => ({
  title: 'Fix it',
  mark: '!7',
  source: 'feat/x',
  target: 'main',
  url: 'https://host/mr/7',
  threads,
  drafts
});

test('header, request facts and footer frame the prompt', () => {
  const text = buildAgentPrompt(facts([]), options, words);
  assert.ok(text.startsWith('HEAD\n'));
  assert.match(text, /## Merge request: Fix it \(!7\)/);
  assert.match(text, /Branch: feat\/x into main/);
  assert.match(text, /Link: https:\/\/host\/mr\/7/);
  assert.match(text, /Review threads \(0\)\n\nNone\./);
  assert.ok(text.trimEnd().endsWith('---\n\nFOOT'));
});

test('threads are ordered by file then line, general comments last', () => {
  const general = {
    ...place(null, null),
    resolved: false,
    notes: [{ author: 'Bo', body: 'hi' }],
    code: null
  };
  const text = buildAgentPrompt(
    facts([general, thread('b.ts', 2, 'B2'), thread('a.ts', 30, 'A30'), thread('a.ts', 4, 'A4')]),
    options,
    words
  );
  const order = ['A4', 'A30', 'B2', 'hi'].map((s) => text.indexOf(`> ${s}`));
  assert.deepEqual(
    [...order].sort((x, y) => x - y),
    order
  );
  assert.ok(order.every((i) => i > 0));
  assert.match(text, /### 4\. General comment/);
});

test('resolved threads are left out unless asked for, and marked when kept', () => {
  const list = [thread('a.ts', 1, 'open'), thread('a.ts', 2, 'done', { resolved: true })];
  const off = buildAgentPrompt(facts(list), options, words);
  assert.ok(!off.includes('done'));
  assert.match(off, /Review threads \(1\)/);
  const on = buildAgentPrompt(facts(list), { ...options, includeResolved: true }, words);
  assert.match(on, /line 2 \[resolved\]/);
  assert.match(on, /Review threads \(2\)/);
});

test('a range names both lines, the removed side is said, replies carry the author', () => {
  const text = buildAgentPrompt(
    facts([
      thread('a.ts', 12, 'range', {
        startLine: 10,
        replies: [{ author: 'Cy', body: 'agreed\nreally' }]
      }),
      thread('a.ts', 3, 'old', { side: 'old' })
    ]),
    options,
    words
  );
  assert.match(text, /`a\.ts` lines 10 to 12/);
  assert.match(text, /`a\.ts` line 3 \(removed line\)/);
  assert.match(text, /reply \*\*Cy\*\*:\n> agreed\n> really/);
});

test('missing code is said instead of an empty block', () => {
  const text = buildAgentPrompt(facts([thread('a.ts', 5, 'x', { code: null })]), options, words);
  assert.match(text, /_Code not available\._/);
  const whole = buildAgentPrompt(
    facts([thread('a.ts', null, 'file note', { code: null })]),
    options,
    words
  );
  assert.match(whole, /`a\.ts` \(whole file\)/);
  assert.ok(!whole.includes('Code not available'));
});

test('code with backticks gets a longer fence', () => {
  const text = buildAgentPrompt(
    facts([thread('a.md', 1, 'x', { code: ['```js'] })]),
    options,
    words
  );
  assert.match(text, /````\n```js\n````/);
});

test('drafts are marked, ordered and can be switched off', () => {
  const draft = (path, line, body, replyTo = null) => ({
    ...place(path, line),
    body,
    replyTo,
    code: null
  });
  const list = [
    draft('z.ts', 1, 'later'),
    draft('a.ts', 9, 'sooner', 't1'),
    draft('a.ts', 9, '  ')
  ];
  const text = buildAgentPrompt(facts([], list), options, words);
  assert.match(text, /My drafts \(2\)/);
  assert.match(text, /### 1\. `a\.ts` line 9 \[draft, reply\]/);
  assert.ok(text.indexOf('sooner') < text.indexOf('later'));
  const off = buildAgentPrompt(facts([], list), { ...options, includeDrafts: false }, words);
  assert.ok(!off.includes('My drafts'));
});

test('byPlace is stable for equal places', () => {
  const items = [thread('a.ts', 1, 'first'), thread('a.ts', 1, 'second')];
  assert.deepEqual(
    byPlace(items).map((i) => i.notes[0].body),
    ['first', 'second']
  );
});

const note = (id, body, position, extra = {}) => ({
  id,
  author: { name: 'Ann', username: 'ann', avatarUrl: null },
  body,
  createdAt: '',
  system: false,
  resolvable: true,
  resolved: false,
  position,
  ...extra
});
const pos = (newLine, startLine = null, extra = {}) => ({
  oldPath: 'a.ts',
  newPath: 'a.ts',
  oldLine: null,
  newLine,
  startLine,
  ...extra
});
const patch = [
  'diff --git a/a.ts b/a.ts',
  '--- a/a.ts',
  '+++ b/a.ts',
  '@@ -1,3 +1,4 @@',
  ' one',
  '-two',
  '+two!',
  '+three',
  ' four'
].join('\n');

test('placeOf reads new, old and file positions', () => {
  assert.deepEqual(placeOf(null), place(null, null));
  assert.deepEqual(placeOf(pos(4, 2)), place('a.ts', 4, 2));
  assert.deepEqual(placeOf(pos(null, null, { oldLine: 2 })), place('a.ts', 2, null, 'old'));
  assert.deepEqual(placeOf(pos(null)), place('a.ts', null, null));
});

test('codeAt quotes a range from the patch and gives null when it is missing', () => {
  assert.deepEqual(codeAt(patch, place('a.ts', 3, 2)), ['two!', 'three']);
  assert.deepEqual(codeAt(patch, place('a.ts', 2, null, 'old')), ['two']);
  assert.equal(codeAt(patch, place('a.ts', 99)), null);
  assert.equal(codeAt(patch, place('other.ts', 1)), null);
  assert.equal(codeAt(null, place('a.ts', 1)), null);
});

test('promptParts drops system notes and plain comments, and places reply drafts', () => {
  const discussions = [
    {
      id: 't1',
      resolvable: true,
      resolved: false,
      notes: [note(1, 'fix', pos(3)), note(2, 'ok', null)]
    },
    {
      id: 't2',
      resolvable: false,
      resolved: false,
      notes: [note(3, 'chat', null, { resolvable: false })]
    },
    {
      id: 't3',
      resolvable: false,
      resolved: false,
      notes: [note(4, 'added commits', null, { system: true })]
    },
    { id: 't4', resolvable: true, resolved: true, notes: [note(5, 'old', pos(1))] }
  ];
  const drafts = [{ id: 1, body: 'me too', position: null, replyTo: 't1' }];
  const parts = promptParts(discussions, drafts, patch);
  assert.equal(parts.threads.length, 2);
  assert.deepEqual(parts.threads[0].code, ['three']);
  assert.deepEqual(
    parts.threads[0].notes.map((n) => n.author),
    ['Ann', 'Ann']
  );
  assert.equal(parts.threads[1].resolved, true);
  assert.equal(parts.drafts[0].path, 'a.ts');
  assert.equal(parts.drafts[0].line, 3);
  assert.deepEqual(parts.drafts[0].code, ['three']);
});
