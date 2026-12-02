// Run with: node --test src/lib/handover-model.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildHandover, excerpt, extractHints, uncheckedItems } from './handover-model.ts';

const words = {
  title: (title, mark) => `Handover: ${title} (${mark})`,
  goal: 'Goal',
  noGoal: 'No description.',
  state: 'Current state',
  left: 'What is left',
  nothingLeft: 'Nothing left.',
  run: 'Run',
  noRun: 'No hints.',
  risks: 'Risks',
  noRisks: 'No risks.',
  links: 'Links',
  commits: (n) => `${n} commits`,
  files: (n, a, r) => `${n} files (+${a} -${r})`,
  pipeline: (s) => `Pipeline: ${s}`,
  approvals: (h, n) => `Approvals ${h}/${n}`,
  approvalsOpen: 'No approvals',
  conflicts: 'Conflicts.',
  draft: 'Draft.',
  mergeable: 'Mergeable.',
  openThreads: (n) => `${n} open threads`,
  noOpenThreads: 'No open threads.',
  failingChecks: (names) => `Failing: ${names}`,
  unchecked: (n) => `${n} unchecked`,
  uncommitted: (n) => `${n} uncommitted`,
  unpushed: (n) => `${n} unpushed`,
  reviewFindings: (n) => `${n} findings`,
  bigChange: (n) => `Big: ${n}`,
  aheadBehind: (a, b) => `${a} ahead, ${b} behind`,
  behindRemote: (b) => `Behind by ${b}`,
  branch: 'Branch',
  linkedRequests: 'Linked',
  children: (d, t) => `${d}/${t} done`,
  stateIssue: (s, a) => `${s}, ${a}`,
  unassigned: 'unassigned',
  missing: 'Left out',
  generated: (when) => `Made ${when}`
};

const facts = {
  kind: 'request',
  title: 'Rate limit the API',
  mark: '!311',
  description:
    'Adds a limit per token.\n\n- [x] done\n- [ ] docs\n```\n- [ ] not a task\n```\n- [ ] metrics',
  branch: 'feat/rate',
  target: 'main',
  commits: [{ shortSha: 'abc1234', title: 'Add the bucket' }],
  files: { count: 3, added: 40, removed: 8 },
  pipeline: { status: 'failed', failed: ['unit', 'lint'] },
  approvals: { have: 1, need: 2 },
  openThreads: [{ where: '`a.ts:3`', author: 'Ana', excerpt: 'Why not   a map?' }],
  hasConflicts: true,
  links: [{ label: 'Request', url: 'https://x/311' }],
  missing: [],
  generatedAt: '2026-12-02 10:00'
};

test('the note has every section and quotes what it knows', () => {
  const text = buildHandover(facts, {}, words);
  for (const heading of [
    '# Handover: Rate limit the API (!311)',
    '## Goal',
    '## Current state',
    '## What is left',
    '## Run',
    '## Risks',
    '## Links'
  ]) {
    assert.ok(text.includes(heading), heading);
  }
  assert.match(text, /Branch: `feat\/rate` → `main`/);
  assert.match(text, /Failing: unit, lint/);
  assert.match(text, /Approvals 1\/2/);
  assert.match(text, /\[Request\]\(https:\/\/x\/311\)/);
  assert.match(text, /"Why not a map\?"/);
  assert.match(text, /Made 2026-12-02 10:00/);
});

test('the same facts give the same text', () => {
  assert.equal(buildHandover(facts, {}, words), buildHandover(facts, {}, words));
});

test('a section the setting turns off is left out', () => {
  const text = buildHandover(facts, { run: false, risks: false, links: false }, words);
  assert.ok(!text.includes('## Run'));
  assert.ok(!text.includes('## Risks'));
  assert.ok(!text.includes('## Links'));
  assert.ok(text.includes('## Goal'));
});

test('unchecked items are read outside code fences', () => {
  assert.deepEqual(uncheckedItems(facts.description), ['docs', 'metrics']);
  assert.match(buildHandover(facts, {}, words), /2 unchecked[\s\S]*- \[ \] docs/);
});

test('a note with almost no facts still reads well', () => {
  const text = buildHandover(
    {
      kind: 'branch',
      title: 'wip',
      mark: 'wip',
      description: '',
      links: [],
      missing: ['pipeline'],
      generatedAt: 'now'
    },
    {},
    words
  );
  assert.match(text, /No description\./);
  assert.match(text, /No hints\./);
  assert.match(text, /No risks\./);
  assert.match(text, /Left out: pipeline/);
  assert.ok(!text.includes('## Links'));
});

test('local branch numbers show as work that is left', () => {
  const text = buildHandover(
    {
      kind: 'branch',
      title: 'wip',
      mark: 'wip',
      description: '',
      uncommitted: 2,
      unpushed: 3,
      behind: 1,
      links: [],
      missing: [],
      generatedAt: 'now'
    },
    {},
    words
  );
  assert.match(text, /2 uncommitted/);
  assert.match(text, /3 unpushed/);
  assert.match(text, /Behind by 1/);
});

test('hints come from run headings and the useful scripts', () => {
  const readme = [
    '# App',
    '```',
    'not a run block',
    '```',
    '## Getting started',
    '```bash',
    'pnpm install',
    'pnpm dev',
    '```',
    '## License',
    '```',
    'MIT',
    '```',
    '### Running the tests',
    '```',
    'pnpm test',
    '```'
  ].join('\n');
  const pkg = JSON.stringify({
    scripts: { dev: 'vite', test: 'vitest', postinstall: 'x', build: 'tsc && vite build' }
  });
  const hints = extractHints(readme, pkg);
  assert.deepEqual(hints.snippets, ['pnpm install\npnpm dev', 'pnpm test']);
  assert.deepEqual(hints.scripts, ['dev: vite', 'test: vitest', 'build: tsc && vite build']);
  assert.deepEqual(extractHints(null, 'not json'), { snippets: [], scripts: [] });
});

test('excerpt cuts at a word', () => {
  assert.equal(excerpt('a  b\n c'), 'a b c');
  assert.equal(excerpt('word '.repeat(50), 20).endsWith('…'), true);
  assert.ok(excerpt('word '.repeat(50), 20).length <= 21);
});
