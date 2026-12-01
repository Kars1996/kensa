// Run with: node --test src/lib/ai-json.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { JsonAnswerError, extractJson, parseAnswer, runJson, validateJson } from './ai-json.ts';
import { GUIDE_SCHEMA, PR_DRAFT_SCHEMA, REVIEW_SCHEMA } from './ai-schemas.ts';

const step = { title: 'Models', summary: 'Adds one.', caveat: null, files: ['a.ts'] };

test('a good guide matches', () => {
  assert.deepEqual(validateJson({ steps: [step] }, GUIDE_SCHEMA), []);
  assert.deepEqual(validateJson({ steps: [{ ...step, caveat: 'Check it.' }] }, GUIDE_SCHEMA), []);
});

test('a missing, mistyped or null field is named', () => {
  assert.match(validateJson({}, GUIDE_SCHEMA)[0], /\$\.steps is missing/);
  assert.match(
    validateJson({ steps: [{ ...step, files: 'a.ts' }] }, GUIDE_SCHEMA)[0],
    /files is string, expected array/
  );
  assert.match(
    validateJson({ steps: [{ ...step, title: null }] }, GUIDE_SCHEMA)[0],
    /title is null/
  );
  const noCaveat = { title: step.title, summary: step.summary, files: step.files };
  assert.match(validateJson({ steps: [noCaveat] }, GUIDE_SCHEMA)[0], /caveat is missing/);
  assert.match(validateJson([], GUIDE_SCHEMA)[0], /is array, expected object/);
});

test('enums and integers are checked', () => {
  const finding = {
    file: 'a.ts',
    line: 3,
    severity: 'blocker',
    title: 't',
    detail: 'd',
    evidence: 'e',
    suggestion: null,
    confidence: 'high'
  };
  const answer = { need: [], findings: [finding] };
  assert.match(validateJson(answer, REVIEW_SCHEMA)[0], /severity is "blocker"/);
  assert.deepEqual(
    validateJson({ need: [], findings: [{ ...finding, severity: 'bug' }] }, REVIEW_SCHEMA),
    []
  );
  assert.deepEqual(
    validateJson({ need: [{ path: 'a', start: 1, end: 9 }], findings: [] }, REVIEW_SCHEMA),
    []
  );
});

test('answers are read with or without words around them', () => {
  assert.deepEqual(parseAnswer('{"a":1}'), { a: 1 });
  assert.deepEqual(parseAnswer('Here it is:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(parseAnswer('no json'), null);
  assert.equal(extractJson('{broken'), null);
});

test('a wrong answer is asked again once with the mistake', async () => {
  const prompts = [];
  const answers = ['{"title":"t"}', '{"title":"t","description":"d"}'];
  const ask = { name: 'x', schema: PR_DRAFT_SCHEMA, system: 's', prompt: 'p', maxTokens: 1 };
  const value = await runJson(ask, async (prompt, attempt) => {
    prompts.push([prompt, attempt]);
    return { text: answers[attempt - 1] };
  });
  assert.deepEqual(value, { title: 't', description: 'd' });
  assert.equal(prompts.length, 2);
  assert.match(prompts[1][0], /Your last answer did not match: \$\.description is missing/);
  assert.equal(prompts[1][1], 2);
});

test('two wrong answers are an error, and a good first answer is not asked twice', async () => {
  const ask = { name: 'x', schema: PR_DRAFT_SCHEMA, system: 's', prompt: 'p', maxTokens: 1 };
  let calls = 0;
  await assert.rejects(
    runJson(ask, async () => {
      calls += 1;
      return { text: 'sorry' };
    }),
    JsonAnswerError
  );
  assert.equal(calls, 2);
  calls = 0;
  await runJson(ask, async () => {
    calls += 1;
    return { text: '{"title":"t","description":"d"}' };
  });
  assert.equal(calls, 1);
});

test('a rule the schema cannot say makes the answer wrong', async () => {
  const ask = {
    name: 'x',
    schema: GUIDE_SCHEMA,
    system: 's',
    prompt: 'p',
    maxTokens: 1,
    check: (answer) => (answer.steps.length === 0 ? 'steps is empty' : null)
  };
  const texts = ['{"steps":[]}', JSON.stringify({ steps: [step] })];
  const seen = [];
  const value = await runJson(ask, async (prompt, attempt) => {
    seen.push(prompt);
    return { text: texts[attempt - 1] };
  });
  assert.equal(value.steps.length, 1);
  assert.match(seen[1], /steps is empty/);
});
