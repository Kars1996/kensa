import type {
  ConflictFileContent,
  ConflictFileInfo,
  ConflictStatus,
  GitRun,
  MergeRequestDetail,
  Segment
} from '@/lib/bindings.gen';
import { NOT_HANDLED } from '@/lib/dev-mock-checks';

/**
 * Sample data for the Conflicts tab in the browser mode (`?fixtures`). Add `?conflicts` to the
 * address to give the sample request conflicts. `?noclone` leaves out the local clone, and
 * `?prepfail` makes preparing fail the way a refused sign-in does. Changes live in memory.
 */
const SEARCH = typeof location === 'undefined' ? '' : location.search;
const ON = SEARCH.includes('conflicts');
const NO_CLONE = SEARCH.includes('noclone');
const PREP_FAIL = SEARCH.includes('prepfail');
const SESSION = '1-5e55105n';

const lines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

const LIMITS: Segment[] = [
  {
    type: 'text',
    lines: lines("import { bucket } from './bucket';\n\nexport const DEFAULTS = {\n  window: 60,\n")
  },
  {
    type: 'conflict',
    id: 1,
    source: lines('  limit: 120,\n  burst: 20,\n'),
    target: lines('  limit: 100,\n'),
    base: lines('  limit: 60,\n'),
    sourceLabel: 'HEAD',
    targetLabel: 'origin/main',
    startLine: 6
  },
  {
    type: 'text',
    lines: lines('};\n\nexport function allow(token: string) {\n  const state = bucket(token);\n')
  },
  {
    type: 'conflict',
    id: 2,
    source: lines('  return state.take(1, DEFAULTS.burst);\n'),
    target: lines('  return state.take(1);\n'),
    base: lines('  return state.take();\n'),
    sourceLabel: 'HEAD',
    targetLabel: 'origin/main',
    startLine: 17
  },
  { type: 'text', lines: lines('}\n') }
];

const README: Segment[] = [
  { type: 'text', lines: lines('# Shop web\n\n') },
  {
    type: 'conflict',
    id: 1,
    source: lines('Requests are limited per token (see `limits.ts`).\n'),
    target: lines('Requests are limited per IP address.\n'),
    base: null,
    sourceLabel: 'HEAD',
    targetLabel: 'origin/main',
    startLine: 3
  },
  { type: 'text', lines: lines('\nRun `pnpm dev` to start.\n') }
];

type Entry = {
  info: ConflictFileInfo;
  content: ConflictFileContent;
};

function text(segments: Segment[]) {
  return segments
    .map((segment) => (segment.type === 'text' ? segment.lines.join('') : ''))
    .join('');
}

function build(): Entry[] {
  const make = (
    path: string,
    kind: ConflictFileInfo['kind'],
    segments: Segment[],
    extra: Partial<ConflictFileInfo & ConflictFileContent> = {}
  ): Entry => ({
    info: {
      path,
      kind,
      binary: extra.binary ?? false,
      tooLarge: extra.tooLarge ?? false,
      resolved: false,
      hunks: segments.filter((segment) => segment.type === 'conflict').length
    },
    content: {
      path,
      kind,
      resolved: false,
      binary: extra.binary ?? false,
      tooLarge: extra.tooLarge ?? false,
      crlf: false,
      base: extra.base ?? null,
      source: extra.source ?? null,
      target: extra.target ?? null,
      merged: text(segments),
      segments
    }
  });
  return [
    make('src/api/limits.ts', 'bothModified', LIMITS),
    make('README.md', 'bothAdded', README),
    make('assets/logo.png', 'bothModified', [], { binary: true }),
    make('src/api/legacy.ts', 'deletedBySource', [], {
      source: null,
      target: 'export const legacy = true;\n'
    })
  ];
}

let entries = build();
let committed = false;

function status(): ConflictStatus {
  const files = entries.map((entry) => entry.info);
  const open = files.filter((file) => !file.resolved).length;
  return {
    session: {
      id: SESSION,
      repoId: 1,
      sourceBranch: 'feat/1242-rate-limit',
      targetBranch: 'main',
      strategy: 'merge',
      diff3: true,
      sourceSha: 'abc1234',
      targetSha: 'def5678',
      path: 'C:/data/conflicts/1-5e55105n'
    },
    phase: committed ? 'committed' : open > 0 ? 'resolving' : 'readyToCommit',
    files,
    resolved: files.length - open,
    total: files.length,
    step: null,
    steps: null,
    stale: false,
    mergeMessage: "Merge branch 'main' into 'feat/1242-rate-limit'",
    head: committed ? '9f8e7d6' : 'abc1234'
  };
}

const run = (op: 'commit' | 'push', output: string): GitRun => ({
  opId: 'conflict-run',
  op,
  outcome: 'passed',
  exitCode: 0,
  failure: null,
  hook: null,
  output,
  elapsedMs: 900,
  sha: op === 'commit' ? '9f8e7d6' : null,
  postOutput: null,
  branch: 'feat/1242-rate-limit',
  remote: 'origin',
  pushedCommits: null,
  newBranch: false,
  setUpstream: false,
  pullRequestUrl: null
});

function settle(path: string) {
  const entry = entries.find((item) => item.info.path === path);
  if (entry) {
    entry.info = { ...entry.info, resolved: true, hunks: 0 };
    entry.content = { ...entry.content, resolved: true };
  }
}

/** A request with conflicts, when the address asks for it. */
export function conflictRequest(request: MergeRequestDetail): MergeRequestDetail {
  if (!ON) return request;
  return {
    ...request,
    mergeStatus: 'conflict',
    row: { ...request.row, hasConflicts: true }
  };
}

/** Answers for the conflict commands. */
export function conflictFixtures(command: string, args: Record<string, unknown>): unknown {
  switch (command) {
    case 'match_local_repo':
      return NO_CLONE ? null : { id: 1, path: 'C:/work/web', name: 'web' };
    case 'prepare_conflicts':
      if (PREP_FAIL) {
        return Promise.reject({
          code: 'unauthorized',
          message: 'fatal: Authentication failed for https://dev.azure.com/example/Shop/_git/web'
        });
      }
      if (args.restart) {
        entries = build();
        committed = false;
      }
      return status();
    case 'conflict_status':
      return status();
    case 'get_conflict_file':
      return entries.find((entry) => entry.info.path === args.path)?.content ?? null;
    case 'save_conflict_resolution': {
      const entry = entries.find((item) => item.info.path === args.path);
      if (entry) entry.content = { ...entry.content, merged: String(args.text) };
      settle(String(args.path));
      return status();
    }
    case 'choose_conflict_side':
      settle(String(args.path));
      return status();
    case 'resolve_all_conflicts':
      entries.forEach((entry) => settle(entry.info.path));
      return status();
    case 'reopen_conflict_file':
      entries = entries.map((entry) =>
        entry.info.path === args.path
          ? {
              info: { ...entry.info, resolved: false, hunks: 1 },
              content: { ...entry.content, resolved: false }
            }
          : entry
      );
      return status();
    case 'commit_conflicts':
      committed = true;
      return run(
        'commit',
        "[feat/1242-rate-limit 9f8e7d6] Merge branch 'main' into 'feat/1242-rate-limit'"
      );
    case 'push_conflicts':
      return run('push', 'To origin\n   abc1234..9f8e7d6  HEAD -> feat/1242-rate-limit');
    case 'abort_conflicts':
      entries = build();
      committed = false;
      return null;
    case 'ai_complete':
      if (!String(args.system).includes('merge one conflict')) return NOT_HANDLED;
      return JSON.stringify({
        merged: '  limit: 100,\n  burst: 20,\n',
        explanation: 'Keeps the target limit of 100 and the burst your branch added.',
        confidence: 'medium'
      });
    default:
      return NOT_HANDLED;
  }
}
