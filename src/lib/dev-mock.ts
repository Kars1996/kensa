import { mockIPC, mockWindows } from '@tauri-apps/api/mocks';

import type {
  CommitInfo,
  Graph,
  GraphRow,
  Instance,
  MergeRequestDetail,
  RepoOverview
} from '@/lib/bindings.gen';
import { checksFixtures, FIXTURE_STAGED, NOT_HANDLED } from '@/lib/dev-mock-checks';
import { conflictFixtures, conflictRequest } from '@/lib/dev-mock-conflicts';
import { diffFixtures } from '@/lib/dev-mock-diff';
import { fileCommentFixtures } from '@/lib/dev-mock-files';
import { personalFixtures } from '@/lib/dev-mock-personal';
import { NOT_PR, prFixtures, prInstances } from '@/lib/dev-mock-pr';
import { reviewFixtures } from '@/lib/dev-mock-review';
import { workflowFixtures } from '@/lib/dev-mock-workflow';
import { FIXTURE_INSTANCE_ID } from '@/lib/issues-fixtures';

const person = { id: 1, name: 'Sam Rivera', username: 'sam.rivera@example.com', avatarUrl: null };

const INSTANCE: Instance = {
  id: FIXTURE_INSTANCE_ID,
  kind: 'azure',
  baseUrl: 'https://dev.azure.com/example',
  version: '',
  username: person.username,
  name: person.name,
  avatarUrl: null,
  caPath: null,
  pollFocusedSecs: 0,
  pollBackgroundSecs: 0
};

/** A request whose description names a work item the samples hold (#1242) and one they do not. */
const REQUEST: MergeRequestDetail = {
  row: {
    instanceId: FIXTURE_INSTANCE_ID,
    projectId: 7777,
    iid: 311,
    title: 'Rate limit the public API (#1242)',
    projectPath: 'Shop/web',
    author: person,
    sourceBranch: 'feat/1242-rate-limit',
    targetBranch: 'main',
    draft: false,
    hasConflicts: false,
    comments: 0,
    webUrl: 'https://dev.azure.com/example/Shop/_git/web/pullrequest/311',
    updatedAt: '2026-10-02T09:00:00Z',
    reason: 'mine',
    reviewing: false,
    mentioned: false,
    headSha: 'abc1234'
  },
  autoMerge: false,
  filesChanged: 3,
  linesAdded: 40,
  linesRemoved: 8,
  description: 'Adds a limit per token.\n\nFixes #1242. Related to #9999, which may not exist.',
  state: 'opened',
  labels: [],
  reviewers: [],
  assignees: [],
  headSha: 'abc1234',
  mergeStatus: 'can_be_merged',
  baseSha: 'def5678',
  startSha: 'def5678',
  createdAt: '2026-10-01T09:00:00Z',
  pipelineStatus: null,
  milestone: null,
  squash: false,
  blockingDiscussionsResolved: true,
  removeSourceBranch: false,
  mergeError: null,
  approvals: null,
  reviewerVotes: [],
  warnings: []
};

const commit = (sha: string, summary: string, body = ''): CommitInfo => ({
  sha,
  shortSha: sha.slice(0, 7),
  summary,
  body,
  author: person.name,
  committedAt: 1_790_000_000
});

const COMMITS: CommitInfo[] = [
  commit('c3d4e5f6a1b2', 'Rate limit the public API per token', 'Related work items: #1242, #9999'),
  commit('b2c3d4e5f6a1', 'Add the token bucket (#1403)'),
  commit('a1b2c3d4e5f6', 'Tidy the settings page')
];

const row = (item: CommitInfo, lane: number, head = false): GraphRow => ({
  sha: item.sha,
  shortSha: item.shortSha,
  parents: [],
  author: item.author,
  committedAt: item.committedAt,
  summary: item.summary,
  refs: head ? [{ name: 'feat/1242-rate-limit', kind: 'head' }] : [],
  lane,
  laneCount: 1,
  edges: [{ kind: 'pass', from: lane, to: lane }]
});

const GRAPH: Graph = {
  rows: COMMITS.map((item, index) => row(item, 0, index === 0)),
  maxLanes: 1,
  truncated: false
};

/** The first commit is not pushed, the others are. */
const OVERVIEW: RepoOverview = {
  status: {
    branch: 'feat/1242-rate-limit',
    upstream: 'origin/main',
    ahead: 1,
    behind: 0,
    staged: [],
    unstaged: []
  },
  unpushed: {
    branch: 'feat/1242-rate-limit',
    range: 'upstream',
    base: 'origin/main',
    commits: [COMMITS[0]],
    truncated: false
  },
  branches: [{ name: 'feat/1242-rate-limit', current: true, remoteOnly: false }]
};

/**
 * Development only. Opening the app in a plain browser with `?fixtures` in the address gives the
 * shell just enough of a core to draw the Issues screens, one request page and one local repo on
 * sample data. Settings live in memory.
 */
const SAMPLE_ME = {
  id: 'p-me',
  name: 'Sam Rivera',
  username: 'sam.rivera@example.com',
  avatarUrl: null
};

/** Six requests for the inbox tables, so selection and the bulk bar have rows to work on. */
const INBOX_ROWS = Array.from({ length: 6 }, (_, index) => ({
  ...REQUEST.row,
  iid: 400 + index,
  title: [
    'Add retry to the sync worker',
    'Fix the flaky login test',
    'Bump the API client',
    'Rename the billing module',
    'Drop the old export',
    'Cache the project list'
  ][index],
  projectPath: index < 3 ? 'Shop/web' : 'Shop/api',
  reason: index % 2 === 0 ? 'review' : 'assigned',
  updatedAt: `2026-10-0${index + 1}T09:00:00Z`
}));

export function installBrowserMock() {
  const settings: Record<string, string> = {
    onboardingCompletedAt: '1',
    issuesFixtures: 'true',
    // The checks panel shows its AI answer from a canned reply.
    aiEnabled: 'true',
    aiProvider: '"claude-code"'
  };
  mockWindows('main');
  mockIPC(
    (command, args) => {
      const payload = (args ?? {}) as { key?: string; value?: string; sha?: string };
      const review = reviewFixtures(command, (args ?? {}) as Record<string, unknown>);
      if (review !== NOT_HANDLED) return review;
      const conflicts = conflictFixtures(command, (args ?? {}) as Record<string, unknown>);
      if (conflicts !== NOT_HANDLED) return conflicts;
      const flow = workflowFixtures(command, (args ?? {}) as Record<string, unknown>);
      if (flow !== NOT_HANDLED) return flow;
      const requests = prFixtures(command, (args ?? {}) as Record<string, unknown>);
      if (requests !== NOT_PR) return requests;
      const checks = checksFixtures(command, (args ?? {}) as Record<string, unknown>);
      if (checks !== NOT_HANDLED) return checks;
      const diff = diffFixtures(command, (args ?? {}) as Record<string, unknown>);
      if (diff !== NOT_HANDLED) return diff;
      const files = fileCommentFixtures(command, (args ?? {}) as Record<string, unknown>);
      if (files !== NOT_HANDLED) return files;
      const personal = personalFixtures(command, (args ?? {}) as Record<string, unknown>);
      if (personal !== NOT_HANDLED) return personal;
      if (command === 'get_settings') return { ...settings };
      if (command === 'set_setting' && payload.key !== undefined) {
        settings[payload.key] = payload.value ?? '';
        return null;
      }
      // Sample mode answers issues from `issues-fixtures.ts`. These only keep a stray call from
      // crashing a screen that expects a page or one issue instead of a list.
      if (command === 'list_issues' || command === 'refresh_issues') {
        return { issues: [], total: 0, me: SAMPLE_ME, fetchedAt: Date.now() };
      }
      if (command === 'list_instances') return [INSTANCE, ...prInstances()];
      if (command === 'list_instances') return [INSTANCE];
      if (command === 'get_inbox') return INBOX_ROWS;
      if (command === 'refresh_inbox') return { rows: INBOX_ROWS, errors: [] };
      if (command === 'get_merge_request') return conflictRequest(REQUEST);
      if (command === 'list_local_repos') return [{ id: 1, path: 'C:/work/web', name: 'web' }];
      if (command === 'get_graph') return GRAPH;
      if (command === 'get_repo_overview') {
        return { ...OVERVIEW, status: { ...OVERVIEW.status, staged: FIXTURE_STAGED } };
      }
      if (command === 'get_commit_detail') {
        const found = COMMITS.find((item) => item.sha === payload.sha) ?? COMMITS[0];
        return { commit: found, patch: '' };
      }
      if (command === 'get_repo_work_items') return null;
      if (/patch$/.test(command)) return '';
      if (command.includes('pipeline')) return null;
      if (command.startsWith('plugin:event|listen')) return 0;
      if (command.startsWith('plugin:')) return null;
      return [];
    },
    { shouldMockEvents: true }
  );
}
