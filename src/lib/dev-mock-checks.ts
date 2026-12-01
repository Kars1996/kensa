import { emit } from '@tauri-apps/api/event';

import type {
  CheckLocation,
  CheckStep,
  GitRun,
  ParsedChecks,
  RepoHooks,
  RepoStatus
} from '@/lib/bindings.gen';

/**
 * Development only. In the `?fixtures` browser mode, a commit or push streams canned hook output so
 * the checks panel can be seen without a Tauri core. The summary of the commit picks the scenario:
 * `lint` (lint-staged with eslint errors), `tsc` (type errors), `timeout` (a hook that went silent)
 * or anything else (a pass). The first push fails in a `pre-push` test run. The second one passes.
 */
export const NOT_HANDLED = Symbol('not handled');

type Scenario = {
  hook: string | null;
  failure: GitRun['failure'];
  outcome: GitRun['outcome'];
  exitCode: number | null;
  lines: string[];
  steps: CheckStep[];
  locations: CheckLocation[];
  post?: string;
};

const E = '\u001b[';
const step = (name: string, status: CheckStep['status'], source = 'lint-staged'): CheckStep => ({
  name,
  status,
  source,
  detail: null
});

const PASS: Scenario = {
  hook: null,
  failure: null,
  outcome: 'passed',
  exitCode: 0,
  lines: [
    `${E}34m[STARTED]${E}39m Preparing lint-staged...`,
    `${E}32m[COMPLETED]${E}39m Preparing lint-staged...`,
    `${E}34m[STARTED]${E}39m Running tasks for staged files...`,
    `${E}34m[STARTED]${E}39m *.{ts,tsx} — 2 files`,
    `${E}34m[STARTED]${E}39m eslint --fix`,
    `${E}32m[COMPLETED]${E}39m eslint --fix`,
    `${E}34m[STARTED]${E}39m oxfmt`,
    `${E}32m[COMPLETED]${E}39m oxfmt`,
    `${E}32m[COMPLETED]${E}39m Running tasks for staged files...`,
    '[feat/1242-rate-limit c3d4e5f] Rate limit the public API per token',
    ' 2 files changed, 18 insertions(+), 3 deletions(-)',
    'post-commit: queued a build for c3d4e5f'
  ],
  steps: [
    step('Preparing lint-staged...', 'passed'),
    step('eslint --fix', 'passed'),
    step('oxfmt', 'passed')
  ],
  locations: [],
  post: 'post-commit: queued a build for c3d4e5f'
};

const LINT: Scenario = {
  hook: 'pre-commit',
  failure: 'hook',
  outcome: 'failed',
  exitCode: 1,
  lines: [
    `${E}34m[STARTED]${E}39m Preparing lint-staged...`,
    `${E}32m[COMPLETED]${E}39m Preparing lint-staged...`,
    `${E}34m[STARTED]${E}39m Running tasks for staged files...`,
    `${E}34m[STARTED]${E}39m eslint --fix`,
    `${E}31m[FAILED]${E}39m eslint --fix ${E}31m[FAILED]${E}39m`,
    `${E}34m[STARTED]${E}39m Reverting to original state because of errors...`,
    `${E}32m[COMPLETED]${E}39m Reverting to original state because of errors...`,
    '',
    `${E}31m✖${E}39m eslint --fix:`,
    '',
    `${E}4m/work/web/src/api/client.ts${E}24m`,
    `  ${E}2m12:7${E}22m   ${E}31merror${E}39m    'token' is assigned a value but never used  ${E}2m@typescript-eslint/no-unused-vars${E}22m`,
    `  ${E}2m40:15${E}22m  ${E}33mwarning${E}39m  Unexpected any. Specify a different type  ${E}2m@typescript-eslint/no-explicit-any${E}22m`,
    '',
    `${E}4m/work/web/src/ui/button.tsx${E}24m`,
    `  ${E}2m3:1${E}22m  ${E}31merror${E}39m  Unable to resolve path to module './missing'  ${E}2mimport/no-unresolved${E}22m`,
    '',
    `${E}31m✖ 3 problems (2 errors, 1 warning)${E}39m`,
    'husky - pre-commit script failed (code 1)'
  ],
  steps: [
    step('Preparing lint-staged...', 'passed'),
    step('eslint --fix', 'failed'),
    step('husky pre-commit', 'failed', 'husky')
  ],
  locations: [
    {
      path: '/work/web/src/api/client.ts',
      line: 12,
      column: 7,
      severity: 'error',
      message: "'token' is assigned a value but never used (@typescript-eslint/no-unused-vars)"
    },
    {
      path: '/work/web/src/api/client.ts',
      line: 40,
      column: 15,
      severity: 'warning',
      message: 'Unexpected any. Specify a different type (@typescript-eslint/no-explicit-any)'
    },
    {
      path: '/work/web/src/ui/button.tsx',
      line: 3,
      column: 1,
      severity: 'error',
      message: "Unable to resolve path to module './missing' (import/no-unresolved)"
    }
  ]
};

const TSC: Scenario = {
  hook: 'pre-commit',
  failure: 'hook',
  outcome: 'failed',
  exitCode: 2,
  lines: [
    '',
    '> web@1.0.0 typecheck /work/web',
    '> tsc --noEmit',
    '',
    `src/lib/ipc.ts(21,5): ${E}31merror${E}39m ${E}90mTS2322: ${E}39mType 'string' is not assignable to type 'number'.`,
    `src/routes/a.tsx(8,3): ${E}31merror${E}39m ${E}90mTS2304: ${E}39mCannot find name 'foo'.`,
    'husky - pre-commit hook exited with code 2 (error)'
  ],
  steps: [step('tsc --noEmit', 'failed', 'script'), step('husky pre-commit', 'failed', 'husky')],
  locations: [
    {
      path: 'src/lib/ipc.ts',
      line: 21,
      column: 5,
      severity: 'error',
      message: "TS2322: Type 'string' is not assignable to type 'number'."
    },
    {
      path: 'src/routes/a.tsx',
      line: 8,
      column: 3,
      severity: 'error',
      message: "TS2304: Cannot find name 'foo'."
    }
  ]
};

const PRE_PUSH: Scenario = {
  hook: 'pre-push',
  failure: 'hook',
  outcome: 'failed',
  exitCode: 1,
  lines: [
    '> web@1.0.0 test /work/web',
    '> vitest run',
    '',
    ` ${E}31m❯${E}39m src/api/limit.test.ts ${E}2m(3 tests | 1 failed)${E}22m`,
    `   ${E}31m×${E}39m rejects the 101st call in a minute`,
    `     ${E}31mAssertionError: expected 200 to be 429${E}39m`,
    'src/api/limit.test.ts:27:20: AssertionError: expected 200 to be 429',
    '',
    ` Test Files  ${E}31m1 failed${E}39m | 4 passed (5)`,
    'error: failed to push some refs to ‘origin’'
  ],
  steps: [step('vitest run', 'failed', 'script')],
  locations: [
    {
      path: 'src/api/limit.test.ts',
      line: 27,
      column: 20,
      severity: 'error',
      message: 'AssertionError: expected 200 to be 429'
    }
  ]
};

const TIMEOUT: Scenario = {
  hook: null,
  failure: null,
  outcome: 'timedOut',
  exitCode: null,
  lines: [
    `${E}34m[STARTED]${E}39m Preparing lint-staged...`,
    `${E}32m[COMPLETED]${E}39m Preparing lint-staged...`,
    `${E}34m[STARTED]${E}39m Running tasks for staged files...`,
    `${E}34m[STARTED]${E}39m cargo test`
  ],
  steps: [step('Preparing lint-staged...', 'passed'), step('cargo test', 'running')],
  locations: []
};

const PUSH_OK: Scenario = {
  hook: null,
  failure: null,
  outcome: 'passed',
  exitCode: 0,
  lines: [
    '> web@1.0.0 test /work/web',
    '> vitest run',
    ' Test Files  5 passed (5)',
    'Enumerating objects: 9, done.',
    'Writing objects: 100% (5/5), 612 bytes | 612.00 KiB/s, done.',
    'remote: Create a pull request for ‘feat/1242-rate-limit’ on Azure DevOps by visiting:',
    'To https://dev.azure.com/example/Shop/_git/web',
    '   a1b2c3d..c3d4e5f  feat/1242-rate-limit -> feat/1242-rate-limit'
  ],
  steps: [step('vitest run', 'passed', 'script')],
  locations: []
};

const HOOKS: RepoHooks = {
  hooks: [
    {
      name: 'pre-commit',
      source: 'husky',
      path: '.husky/pre-commit',
      commands: ['npx lint-staged', 'pnpm typecheck'],
      executable: true
    },
    {
      name: 'pre-push',
      source: 'husky',
      path: '.husky/pre-push',
      commands: ['pnpm test'],
      executable: true
    },
    {
      name: 'post-commit',
      source: '.git/hooks',
      path: '.git/hooks/post-commit',
      commands: ['./scripts/queue-build.sh'],
      executable: true
    }
  ],
  hooksPath: '.husky/_',
  husky: true,
  lintStaged: true,
  preCommitHooks: [],
  hasPreCommitConfig: false
};

const STAGED: RepoStatus['staged'] = [
  { path: 'src/api/client.ts', oldPath: null, status: 'modified' },
  { path: 'src/ui/button.tsx', oldPath: null, status: 'modified' }
];

let current: Scenario = PASS;
let pushes = 0;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function stream(opId: string, scenario: Scenario): Promise<GitRun> {
  const started = Date.now();
  current = scenario;
  for (const line of scenario.lines) {
    await emit('git-progress', { opId, lines: [{ stream: 'out', text: line }] });
    await wait(scenario.outcome === 'timedOut' ? 250 : 380);
  }
  if (scenario.outcome === 'timedOut') await wait(1500);
  return {
    opId,
    op: 'commit',
    outcome: scenario.outcome,
    exitCode: scenario.exitCode,
    failure: scenario.failure,
    hook: scenario.hook,
    output: scenario.lines.join('\n'),
    elapsedMs: Date.now() - started,
    sha: null,
    postOutput: scenario.post ?? null,
    branch: null,
    remote: null,
    pushedCommits: null,
    newBranch: false,
    setUpstream: false,
    pullRequestUrl: null
  };
}

/** Answers the commands of the checks panel. Anything else is left to the rest of the mock. */
export function checksFixtures(command: string, payload: Record<string, unknown>): unknown {
  if (command === 'get_repo_hooks') return HOOKS;
  if (command === 'ai_agents') return [{ id: 'claude-code', installed: true, version: 'fixture' }];
  if (command === 'ai_complete') {
    const answer = [
      '### What failed',
      'The `pre-commit` hook ran `eslint --fix` and it reported 2 errors, so git stopped the commit.',
      '',
      '### Likely cause',
      '`token` in `src/api/client.ts` is assigned and never read, and `./missing` does not exist.',
      '',
      '### Steps to fix',
      '1. Remove or use the `token` variable at line 12.',
      '2. Fix the import in `src/ui/button.tsx` line 3, or create the file:',
      '```',
      'ls src/ui',
      '```',
      '3. Stage the files and commit again:',
      '```',
      'git add src/api/client.ts src/ui/button.tsx',
      '```',
      '',
      '### Safe to retry or skip?',
      'Safe to retry once fixed. Skipping with `--no-verify` would commit an unresolved import.'
    ].join('\n');
    return wait(700).then(() => answer);
  }
  if (command === 'cancel_git_op' || command === 'read_context_lines') return null;
  if (command === 'parse_git_output') {
    const state = payload.state as string;
    const steps = current.steps.map((item) =>
      state === 'running' && item.status !== 'passed'
        ? { ...item, status: 'running' as const }
        : item
    );
    const errors = current.locations.filter((item) => item.severity === 'error').length;
    const parsed: ParsedChecks = {
      steps: state === 'running' ? steps.slice(0, 2) : current.steps,
      locations: state === 'running' ? [] : current.locations,
      missingCommand: null,
      errors,
      warnings: current.locations.length - errors
    };
    return parsed;
  }
  if (command === 'commit_changes') {
    const request = payload.request as { summary: string; noVerify: boolean };
    const summary = request.summary.toLowerCase();
    const base = summary.includes('timeout')
      ? TIMEOUT
      : summary.includes('tsc')
        ? TSC
        : summary.includes('lint')
          ? LINT
          : PASS;
    const scenario = request.noVerify ? PASS : base;
    return stream(payload.opId as string, scenario).then((run) => ({
      ...run,
      op: 'commit',
      sha: run.outcome === 'passed' ? 'c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4' : null
    }));
  }
  if (command === 'push_branch') {
    pushes += 1;
    const request = payload.request as { noVerify: boolean };
    const scenario = pushes === 1 && !request.noVerify ? PRE_PUSH : PUSH_OK;
    return stream(payload.opId as string, scenario).then((run) => ({
      ...run,
      op: 'push',
      branch: 'feat/1242-rate-limit',
      remote: 'origin',
      pushedCommits: run.outcome === 'passed' ? 1 : null
    }));
  }
  return NOT_HANDLED;
}

/** The staged files the sample repo shows, so the commit button is on. */
export const FIXTURE_STAGED = STAGED;
