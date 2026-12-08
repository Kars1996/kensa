// Run with: node --test src/lib/mention-model.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  linkMentions,
  mentionLabel,
  mentionQuery,
  mentionSyntax,
  readMention
} from './mention-model.ts';

const GUID = '6A8D8C60-9D9E-4F43-8A6E-0F4F1C1D2E01';
const person = { id: GUID, name: 'Inmeet Khurana', username: 'inmeet.khurana@contoso.com' };

test('GitLab and GitHub mention the handle', () => {
  const who = { id: '7', name: 'Ada Lovelace', username: 'ada' };
  assert.equal(mentionSyntax('gitlab', who), '@ada');
  assert.equal(mentionSyntax('github', who), '@ada');
});

test('a handle given as an email loses the domain', () => {
  assert.equal(mentionSyntax('github', person), '@inmeet.khurana');
});

test('Azure DevOps mentions the identity id', () => {
  assert.equal(mentionSyntax('azure', person), `@<${GUID}>`);
});

test('Azure falls back to the handle when the id is not a GUID', () => {
  assert.equal(mentionSyntax('azure', { ...person, id: 'abc' }), '@inmeet.khurana');
});

test('a chip shows the display name', () => {
  assert.equal(mentionLabel(person), '@Inmeet Khurana');
});

test('reads one mention from the start of a string', () => {
  assert.deepEqual(readMention('azure', `@<${GUID}> hi`), {
    raw: `@<${GUID}>`,
    key: GUID.toLowerCase()
  });
  assert.deepEqual(readMention('gitlab', '@ada, thanks'), { raw: '@ada', key: 'ada' });
  assert.deepEqual(readMention('gitlab', '@org/team x'), { raw: '@org/team', key: 'org/team' });
  assert.equal(readMention('gitlab', '@ nobody'), null);
  assert.equal(readMention('github', `@<${GUID}>`), null);
});

test('links Azure mentions with the known name', () => {
  const out = linkMentions(`ping @<${GUID}> now`, 'azure', (key) =>
    key === GUID.toLowerCase() ? 'Inmeet Khurana' : undefined
  );
  assert.equal(out, `ping [@Inmeet Khurana](kensa-mention:${GUID.toLowerCase()}) now`);
});

test('an unknown Azure id still gets a chip', () => {
  assert.match(
    linkMentions(`@<${GUID}>`, 'azure', () => undefined),
    /^\[@someone\]\(kensa-mention:/
  );
});

test('links handles but not emails, code or links', () => {
  const src = 'hi @ada and mail ada@example.com, `@code`, [@x](http://a/b), https://h/@y';
  const out = linkMentions(src, 'github', () => undefined);
  assert.equal(
    out,
    'hi [@ada](kensa-mention:ada) and mail ada@example.com, `@code`, [@x](http://a/b), https://h/@y'
  );
});

test('leaves fenced code alone', () => {
  const src = '```\n@ada\n```\n@bob';
  assert.equal(
    linkMentions(src, 'gitlab', () => undefined),
    '```\n@ada\n```\n[@bob](kensa-mention:bob)'
  );
});

test('Azure ids are not read as handles on Azure', () => {
  const out = linkMentions(`@<${GUID}>`, 'azure', () => 'A');
  assert.equal(out.includes('kensa-mention:6a8d'), true);
  assert.equal((out.match(/kensa-mention/g) ?? []).length, 1);
});

test('finds the word being typed after an @', () => {
  assert.deepEqual(mentionQuery('hello @in'), { query: 'in', from: 6 });
  assert.deepEqual(mentionQuery('@'), { query: '', from: 0 });
  assert.equal(mentionQuery('mail me at a@b'), null);
  assert.equal(mentionQuery('hello @in there'), null);
});
