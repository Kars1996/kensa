// Run with: node --test src/lib/upload-names.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extensionOf, isGenericName, randomId, uploadName } from './upload-names.ts';

const fixed = () => 'abc12345';

test('generic names are found', () => {
  for (const name of [
    'image.png',
    'Image.PNG',
    'image (1).png',
    'image-2.jpg',
    'Screenshot 2026-12-01 at 10.22.33.png',
    'Screenshot_20261201-102233.png',
    'Screen Shot 2026-12-01.png',
    'Untitled.png',
    'Untitled 3.gif',
    'IMG_1234.jpeg',
    'pasted-image.png'
  ]) {
    assert.equal(isGenericName(name), true, name);
  }
});

test('meaningful names are kept', () => {
  for (const name of ['login-error.png', 'architecture.svg', 'imagery.png', 'report.pdf']) {
    assert.equal(isGenericName(name), false, name);
  }
});

test('the extension is kept in lower case', () => {
  assert.equal(extensionOf('a.PNG'), '.png');
  assert.equal(extensionOf('archive.tar.gz'), '.gz');
  assert.equal(extensionOf('noext'), '');
  assert.equal(extensionOf('trailing.'), '');
});

test('the mode decides which names change', () => {
  assert.equal(uploadName('image.png', 'off', fixed), 'image.png');
  assert.equal(uploadName('image.png', 'generic', fixed), 'abc12345.png');
  assert.equal(uploadName('login-error.png', 'generic', fixed), 'login-error.png');
  assert.equal(uploadName('login-error.PNG', 'all', fixed), 'abc12345.png');
  assert.equal(uploadName('Untitled', 'generic', fixed), 'abc12345');
});

test('the random id is short and safe', () => {
  const id = randomId();
  assert.match(id, /^[a-z0-9]{8}$/);
  assert.notEqual(randomId(), randomId());
});
