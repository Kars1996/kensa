import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { MarkdownManager } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
// Run with: node --test src/lib/markdown-table.test.mjs
// Parses GFM with the editor's own table extension and writes it back, with no DOM needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const manager = new MarkdownManager({
  extensions: [StarterKit, TableKit, Image.configure({ inline: true })]
});
const source = ['| Name | Note |', '| --- | --- |', '| **a** | `b` |', '| c | d |'].join('\n');

test('a table parses into table nodes', () => {
  const table = manager.parse(source).content[0];
  assert.equal(table.type, 'table');
  assert.equal(table.content.length, 3);
  assert.equal(table.content[0].content[0].type, 'tableHeader');
});

test('a table serialises back to GFM and stays stable', () => {
  const out = manager.serialize(manager.parse(source));
  assert.match(out, /\| Name\s+\| Note \|/);
  assert.match(out, /\| -{3,} \| -{3,} \|/);
  assert.match(out, /\*\*a\*\*/);
  assert.equal(manager.serialize(manager.parse(out)), out);
});

test('alignment is kept', () => {
  const aligned = ['| L | C | R |', '| :-- | :-: | --: |', '| 1 | 2 | 3 |'].join('\n');
  const out = manager.serialize(manager.parse(aligned));
  assert.match(out, /\| :-+ \| :-+: \| -+: \|/);
});

test('a picture in a cell is kept as markdown inside the cell', () => {
  const withImage = ['| Name | Shot |', '| --- | --- |', '| a | ![b](https://x/y.png) |'].join(
    '\n'
  );
  const out = manager.serialize(manager.parse(withImage));
  assert.match(out, /\| a\s+\| !\[b\]\(https:\/\/x\/y\.png\) \|/);
  assert.equal(manager.serialize(manager.parse(out)), out);
});
