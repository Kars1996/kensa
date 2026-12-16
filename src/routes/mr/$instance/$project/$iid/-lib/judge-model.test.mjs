// Run with: node --test src/lib/judge-model.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  judgeKey,
  judgePrompt,
  numberedWindow,
  parseJudge,
  runPool,
  summarize,
  suggestionBlock
} from './judge-model.ts';

const ok = {
  verdict: 'valid',
  confidence: 'high',
  reasoning: 'The loop reads past the end at line 12.',
  action: { kind: 'change', text: 'for (let i = 0; i < n; i += 1) {' },
  addressed: 'no'
};

test('a good answer is kept', () => {
  const result = parseJudge(ok, { sha: 'abc', canSuggest: true });
  assert.equal(result.verdict, 'valid');
  assert.equal(result.confidence, 'high');
  assert.deepEqual(result.action, { kind: 'change', code: 'for (let i = 0; i < n; i += 1) {' });
  assert.equal(result.sha, 'abc');
});

test('a bad verdict becomes unclear and a bad confidence becomes low', () => {
  const result = parseJudge(
    { ...ok, verdict: 'certainly', confidence: 'certain' },
    { sha: 'a', canSuggest: true }
  );
  assert.equal(result.verdict, 'unclear');
  assert.equal(result.confidence, 'low');
});

test('there is no confidence above high', () => {
  const result = parseJudge({ ...ok, confidence: '100%' }, { sha: 'a', canSuggest: true });
  assert.equal(result.confidence, 'low');
});

test('a change with no line to attach to becomes a reply that shows the code', () => {
  const result = parseJudge(ok, { sha: 'a', canSuggest: false });
  assert.equal(result.action.kind, 'reply');
  assert.match(result.action.text, /for \(let i/);
});

test('an empty action is none, and no reasoning means no answer', () => {
  assert.deepEqual(
    parseJudge({ ...ok, action: { kind: 'reply', text: '' } }, { sha: 'a', canSuggest: true })
      .action,
    {
      kind: 'none'
    }
  );
  assert.equal(parseJudge({ ...ok, reasoning: '  ' }, { sha: 'a', canSuggest: true }), null);
  assert.equal(parseJudge('nope', { sha: 'a', canSuggest: true }), null);
  assert.equal(parseJudge(null, { sha: 'a', canSuggest: true }), null);
});

test('lengths are capped', () => {
  const result = parseJudge({ ...ok, reasoning: 'x'.repeat(5000) }, { sha: 'a', canSuggest: true });
  assert.equal(result.reasoning.length, 700);
});

test('the key changes with the head commit', () => {
  assert.notEqual(judgeKey('t1', 'aaaaaaaaaaaaaaaa'), judgeKey('t1', 'bbbbbbbbbbbbbbbb'));
  assert.equal(judgeKey('t1', 'aaaaaaaaaaaaaaaa'), judgeKey('t1', 'aaaaaaaaaaaaaaaa'));
});

test('the window is thirty lines either side and numbered', () => {
  const text = Array.from({ length: 100 }, (_, index) => `line ${index + 1}`).join('\n');
  const window = numberedWindow(text, 50, 30).split('\n');
  assert.equal(window.length, 61);
  assert.match(window[0], /^\s+20\s+line 20$/);
  assert.match(window.at(-1), /^\s+80\s+line 80$/);
  assert.equal(numberedWindow('a\nb', 1, 30).split('\n').length, 2);
});

test('the prompt says when nothing later was shown', () => {
  const base = {
    path: 'src/a.ts',
    line: 3,
    notes: [{ author: 'Ana', body: 'Off by one?' }],
    hunk: '   3 + x',
    window: '   3  x',
    title: 'T'
  };
  assert.match(judgePrompt({ ...base, later: null }), /"addressed" is "unknown"/);
  assert.match(
    judgePrompt({ ...base, later: 'diff --git' }),
    /since the comment was written:\ndiff/
  );
  assert.match(judgePrompt({ ...base, line: null, later: null }), /whole file/);
});

test('counts group addressed apart from valid', () => {
  const make = (verdict) => ({ verdict });
  const counts = summarize(
    ['valid', 'valid', 'partly', 'already-addressed', 'nit', 'unclear'].map(make)
  );
  assert.deepEqual(counts, { valid: 2, partly: 1, unclear: 1, addressed: 1, nit: 1 });
});

test('the suggestion block is a fenced suggestion', () => {
  assert.equal(suggestionBlock('a\nb'), '```suggestion\na\nb\n```');
});

test('the pool never runs more than the limit at once and keeps order', async () => {
  let running = 0;
  let peak = 0;
  const order = [];
  const results = await runPool([1, 2, 3, 4, 5, 6], 2, async (item) => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running -= 1;
    order.push(item);
    if (item === 4) throw new Error('boom');
    return item * 10;
  });
  assert.equal(peak, 2);
  assert.deepEqual(
    results.map((entry) => (entry.ok ? entry.value : 'x')),
    [10, 20, 30, 'x', 50, 60]
  );
  assert.equal(order.length, 6);
});

test('the pool stops starting work when asked', async () => {
  let stop = false;
  const started = [];
  const results = await runPool(
    [1, 2, 3, 4, 5],
    1,
    async (item) => {
      started.push(item);
      if (item === 2) stop = true;
      return item;
    },
    { stopped: () => stop }
  );
  assert.deepEqual(started, [1, 2]);
  assert.equal(results[2], null);
});

test('the pool reports progress', async () => {
  const seen = [];
  await runPool([1, 2, 3], 2, async (item) => item, {
    onDone: (done, total) => seen.push([done, total])
  });
  assert.deepEqual(seen.at(-1), [3, 3]);
  assert.equal(seen.length, 3);
});
