import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fenceLanguage } from './fence-language.ts';

const formats = { rs: 'rust', ts: 'typescript', tsx: 'tsx', py: 'python' };

test('a language name is kept and an extension is mapped', () => {
  assert.equal(fenceLanguage('rust', formats), 'rust');
  assert.equal(fenceLanguage('TypeScript', formats), 'typescript');
  assert.equal(fenceLanguage('py', formats), 'python');
  assert.equal(fenceLanguage(' tsx ', formats), 'tsx');
});

test('an empty or unknown tag is plain text', () => {
  assert.equal(fenceLanguage('', formats), 'text');
  assert.equal(fenceLanguage('brainfork', formats), 'text');
  assert.equal(fenceLanguage('constructor', formats), 'text');
});
