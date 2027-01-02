import assert from 'node:assert/strict';
import { test } from 'node:test';

import { requestLinks } from './request-links.ts';

test('each host gets its own address for the files and the branch', () => {
  assert.deepEqual(requestLinks('github', 'https://github.com/acme/web/pull/12', 'feat/a#1'), {
    files: 'https://github.com/acme/web/pull/12/files',
    branch: 'https://github.com/acme/web/tree/feat/a%231'
  });
  assert.deepEqual(
    requestLinks('gitlab', 'https://git.example.com/a/b/-/merge_requests/3', 'feat/a'),
    {
      files: 'https://git.example.com/a/b/-/merge_requests/3/diffs',
      branch: 'https://git.example.com/a/b/-/tree/feat/a'
    }
  );
  assert.deepEqual(
    requestLinks('azure', 'https://dev.azure.com/o/p/_git/r/pullrequest/9', 'feat/a'),
    {
      files: 'https://dev.azure.com/o/p/_git/r/pullrequest/9?_a=files',
      branch: 'https://dev.azure.com/o/p/_git/r?version=GBfeat%2Fa'
    }
  );
});
