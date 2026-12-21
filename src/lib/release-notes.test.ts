// Run with `npm test`. Node strips the types, so no test runner is needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { releaseNoteLines } from './release-notes.ts';

test('keeps bullets and strips markup', () => {
  const notes = '- Open **images** with a `slider`.\n* See [the docs](https://example.com).';
  assert.deepEqual(releaseNoteLines(notes), ['Open images with a slider.', 'See the docs.']);
});

test('drops headings, images, html and the compare link', () => {
  const notes = [
    '### Added',
    '- One thing',
    '![shot](https://example.com/a.png)',
    '<img src="https://example.com/b.png">',
    '[Every commit in v1.0.0](https://example.com/compare)'
  ].join('\n');
  assert.deepEqual(releaseNoteLines(notes), ['One thing']);
});

test('keeps plain sentences', () => {
  assert.deepEqual(releaseNoteLines('Fixes and small improvements.'), [
    'Fixes and small improvements.'
  ]);
});
