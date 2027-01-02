import type {
  Discussion,
  MergeRequestRow,
  MrCommit,
  MrVersion,
  PipelineInfo,
  PipelineJob,
  WorkResult
} from '@/lib/bindings.gen';
import { NOT_HANDLED } from '@/lib/dev-mock-checks';
import { FIXTURE_INSTANCE_ID } from '@/lib/issues-fixtures/data';

/**
 * Development only. Sample answers for "work on this", the handover note and the comment judge in
 * the `?fixtures` browser mode. Add `&workflow` to the address for a request with threads on
 * `src/limit.ts`, a failing pipeline and saved versions. `&dirty=1` makes the clone look dirty,
 * and `&norepo=1` removes the local clone, to see the other steps of the dialog.
 */
const query = () => new URLSearchParams(globalThis.location?.search ?? '');
const workflowOn = () => query().has('workflow');

const author = { id: 2, name: 'Ada Lovelace', username: 'ada', avatarUrl: null };

const FILE = `export const WINDOW_SECS = 60;
export function limit(token: string) {
  const base = 100;
  return token.startsWith('pro_') ? base * 10 : base;
}
const BURST = 20;
`;

const PATCH = `diff --git a/src/limit.ts b/src/limit.ts
new file mode 100644
index 0000000..2222222
--- /dev/null
+++ b/src/limit.ts
@@ -0,0 +1,6 @@
+export const WINDOW_SECS = 60;
+export function limit(token: string) {
+  const base = 100;
+  return token.startsWith('pro_') ? base * 10 : base;
+}
+export const BURST = 20;
`;

/** What changed in the file after the comments, so one of them reads as handled. */
const LATER = `diff --git a/src/limit.ts b/src/limit.ts
--- a/src/limit.ts
+++ b/src/limit.ts
@@ -2,4 +2,4 @@
 export function limit(token: string) {
-  const base = 50;
+  const base = 100;
   return token.startsWith('pro_') ? base * 10 : base;
`;

const position = (line: number) => ({
  oldPath: 'src/limit.ts',
  newPath: 'src/limit.ts',
  oldLine: null,
  newLine: line,
  startLine: null
});

const thread = (id: string, line: number, body: string, replies: string[] = []): Discussion => ({
  id,
  resolvable: true,
  resolved: false,
  status: 'active',
  notes: [body, ...replies].map((text, index) => ({
    id: Number(id) * 10 + index,
    remoteId: `${id}${index}`,
    author:
      index === 0
        ? author
        : { id: 1, name: 'Sam Rivera', username: 'sam.rivera@example.com', avatarUrl: null },
    body: text,
    createdAt: `2026-10-02T1${index}:00:00Z`,
    system: false,
    resolvable: true,
    resolved: false,
    position: position(line),
    role: null
  }))
});

const buildJob = (id: number, name: string, status: string, durationSecs: number): PipelineJob => ({
  id,
  name,
  stage: 'CI',
  status,
  durationSecs,
  webUrl: 'https://ci.example.com/5',
  build: { checkId: 'ci', buildId: 99, logId: id }
});

const THREADS: Discussion[] = [
  thread('71', 4, 'Magic number: what is the 10 for? Please name it.'),
  thread('72', 3, 'Why 100? Can this be configurable per token?', [
    'Not yet, tracked in the backlog.'
  ])
];

const VERSIONS: MrVersion[] = [
  {
    id: 1,
    headSha: 'old0001',
    baseSha: 'def5678',
    startSha: 'def5678',
    createdAt: '2026-10-01T09:00:00Z'
  },
  {
    id: 2,
    headSha: 'abc1234',
    baseSha: 'def5678',
    startSha: 'def5678',
    createdAt: '2026-10-03T09:00:00Z'
  }
];

const COMMITS: MrCommit[] = [
  {
    sha: 'c3d4e5f6a1b2',
    shortSha: 'c3d4e5f',
    title: 'Rate limit the public API per token',
    authorName: 'Sam Rivera',
    committedAt: '2026-10-03T09:00:00Z',
    parentSha: 'b2c3d4e5f6a1'
  },
  {
    sha: 'b2c3d4e5f6a1',
    shortSha: 'b2c3d4e',
    title: 'Add the token bucket',
    authorName: 'Sam Rivera',
    committedAt: '2026-10-02T09:00:00Z',
    parentSha: 'a1b2c3d4e5f6'
  }
];

const LINKED: Array<
  Pick<
    MergeRequestRow,
    'instanceId' | 'projectId' | 'iid' | 'title' | 'webUrl' | 'draft' | 'targetBranch'
  >
> = [
  {
    instanceId: FIXTURE_INSTANCE_ID,
    projectId: 7777,
    iid: 311,
    title: 'Rate limit the public API (#1242)',
    webUrl: 'https://dev.azure.com/example/Shop/_git/web/pullrequest/311',
    draft: false,
    targetBranch: 'main'
  }
];

const README = `# Web

## Getting started

\`\`\`bash
pnpm install
pnpm dev
\`\`\`

## Running the tests

\`\`\`bash
pnpm test
\`\`\`
`;

const PACKAGE = JSON.stringify({
  scripts: { dev: 'vite', test: 'vitest run', build: 'tsc && vite build' }
});

const JUDGED: Record<string, unknown> = {
  magic: {
    verdict: 'valid',
    confidence: 'medium',
    reasoning:
      'The factor 10 on line 4 has no name and the tier rule `pro_` is also inline, so a reader cannot tell what the 10 means. A named constant fixes it without changing behaviour.',
    action: {
      kind: 'change',
      text: "  return token.startsWith('pro_') ? base * PRO_FACTOR : base;"
    },
    addressed: 'no'
  },
  config: {
    verdict: 'already-addressed',
    confidence: 'low',
    reasoning:
      'Line 3 sets `base` to 100 and the later push changed it from 50, so the value was reviewed. Making it configurable was answered as backlog work in the reply, so the code is not expected to change here.',
    action: {
      kind: 'reply',
      text: 'Agreed, the value is fixed for now. I opened a follow-up so we can make it configurable per token.'
    },
    addressed: 'yes'
  },
  other: {
    verdict: 'unclear',
    confidence: 'low',
    reasoning:
      'The comment is about the page, not about code in the lines shown, so the code cannot settle it.',
    action: { kind: 'ask', text: 'Which section of the API docs should this page move under?' },
    addressed: 'unknown'
  }
};

const NARRATIVE = `# Handover: Rate limit the public API (!311)

## Goal
Add a request limit per token to the public API, so one client cannot use all the capacity.

## Current state
The branch \`feat/1242-rate-limit\` has a token bucket and the limit itself in 2 commits. The pipeline failed in the \`unit\` job, and 2 threads on \`src/limit.ts\` are still open.

## What is left
Answer the 2 open threads, fix the failing \`unit\` job and finish the unchecked items in the description.

## How to run and test it
Run \`pnpm install\` and \`pnpm dev\`. Run the tests with \`pnpm test\`.

## Risks and gotchas
The request has no approvals yet. Nothing else stands out.
`;

const base = (id: number): WorkResult => ({
  status: 'done',
  repoId: id,
  path: 'C:/work/web',
  branch: 'feat/1242-rate-limit',
  worktree: false,
  stashed: false,
  created: false,
  alreadyThere: false,
  dirtyFiles: 0
});

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

/** Answers the work flow commands. Anything else is not handled. */
export function workflowFixtures(command: string, args: Record<string, unknown>): unknown {
  switch (command) {
    case 'work_branch_name': {
      const kind = String(args.kind).toLowerCase().includes('bug') ? 'bugfix' : 'feature';
      return `${kind}/${String(args.id)}-${slug(String(args.title))}`;
    }
    case 'match_local_repo':
      return query().has('norepo') ? null : { id: 1, path: 'C:/work/web', name: 'web' };
    case 'get_repo_work_items':
      return { instanceId: FIXTURE_INSTANCE_ID, project: 'Platform', repo: 'web' };
    case 'linked_for_branch':
      return LINKED;
    case 'checkout_request_branch':
    case 'prepare_work_branch': {
      const options = args.options as { dirty: string; method: string };
      if (query().has('dirty') && options.dirty === 'ask' && options.method !== 'worktree') {
        return { ...base(1), status: 'needsDecision', dirtyFiles: 3, branch: '' };
      }
      const branch = command === 'prepare_work_branch' ? String(args.name) : String(args.branch);
      const worktree = options.method === 'worktree' || options.dirty === 'worktree';
      return {
        ...base(worktree ? 2 : 1),
        branch,
        worktree,
        stashed: options.dirty === 'stash' && query().has('dirty'),
        created: command === 'prepare_work_branch',
        path: worktree ? 'C:/work/.worktrees/' + slug(branch) : 'C:/work/web'
      };
    }
    case 'add_local_repo':
      return { id: 2, path: String(args.path), name: 'web-worktree' };
    case 'save_text_file':
      return null;
    case 'plugin:dialog|save': {
      const options = args.options as { defaultPath?: string } | undefined;
      return `C:/Users/sam/Documents/${options?.defaultPath ?? 'handover.md'}`;
    }
    case 'read_file_version':
      return args.path === 'README.md' ? README : args.path === 'package.json' ? PACKAGE : null;
    case 'post_comment':
    case 'add_issue_comment':
      return command === 'post_comment'
        ? null
        : {
            id: 'c-new',
            author,
            body: String(args.body),
            createdAt: '2026-10-04T09:00:00Z',
            edited: false
          };
    case 'ai_complete': {
      const system = String(args.system ?? '');
      const prompt = String(args.prompt ?? '');
      if (system.includes('judge one review comment')) {
        if (prompt.includes('Magic number')) return JSON.stringify(JUDGED.magic);
        if (prompt.includes('configurable')) return JSON.stringify(JUDGED.config);
        return JSON.stringify(JUDGED.other);
      }
      if (system.includes('handover note')) return NARRATIVE;
      return NOT_HANDLED;
    }
    default:
      break;
  }
  if (!workflowOn()) return NOT_HANDLED;
  switch (command) {
    case 'get_discussions':
      return THREADS;
    case 'get_merge_request_patch':
      return PATCH;
    case 'get_merge_request_file':
      return args.path === 'src/limit.ts' ? FILE : null;
    case 'get_merge_request_versions':
      return VERSIONS;
    case 'get_range_patch':
      return LATER;
    case 'get_merge_request_commits':
      return COMMITS;
    case 'get_merge_request_pipeline':
      return {
        id: 5,
        status: 'failed',
        webUrl: 'https://ci.example.com/5',
        buildsLocked: false,
        jobs: [
          buildJob(1, 'Tests', 'failed', 31),
          buildJob(2, 'Lint', 'success', 12),
          {
            id: 3,
            name: 'Load test',
            stage: 'Build validation',
            status: 'pending',
            durationSecs: null,
            webUrl: '',
            build: { checkId: 'load', buildId: null, logId: null }
          },
          {
            id: 4,
            name: 'Required reviewers',
            stage: 'Reviewers',
            status: 'success',
            durationSecs: null,
            webUrl: '',
            build: null
          }
        ]
      } satisfies PipelineInfo;
    case 'get_build_log':
      return args.logId === 1
        ? '##[section]Starting: npm test\n✖ limit() gives pro tokens 1000 calls\n  expected 1000, got 100\n##[error]Process completed with exit code 1.'
        : '##[section]Starting: npm run lint\nNo problems found.';
    case 'run_check':
      return null;
    default:
      return NOT_HANDLED;
  }
}
