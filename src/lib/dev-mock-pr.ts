import type {
  BranchRange,
  CommitInfo,
  CreatedRequest,
  Instance,
  PrContext,
  PrTemplate,
  RequestPerson
} from '@/lib/bindings.gen';
import { FIXTURE_INSTANCE_ID } from '@/lib/issues-fixtures/data';

/**
 * Development only. The create pull request dialog in the `?fixtures` browser mode. Add `&pr=github`
 * or `&pr=gitlab` to the address to see the dialog for those hosts. Azure DevOps is the default.
 */
export const NOT_PR = Symbol('not a pull request command');

type Kind = 'azure' | 'github' | 'gitlab';

const kindOf = (): Kind => {
  const found = new URLSearchParams(globalThis.location?.search ?? '').get('pr');
  return found === 'github' || found === 'gitlab' ? found : 'azure';
};

const ME = 'sam.rivera@example.com';

const commit = (sha: string, summary: string, body = ''): CommitInfo => ({
  sha,
  shortSha: sha.slice(0, 6),
  summary,
  body,
  author: 'Sam Rivera',
  committedAt: 1_790_000_000
});

// Newest first, as `git log` gives them.
const COMMITS: CommitInfo[] = [
  commit(
    'c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
    'Rate limit the public API per token',
    'Requests over the limit get a 429 and a Retry-After header.'
  ),
  commit('b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3', 'Add the token bucket')
];

const PATCH = `diff --git a/src/api/limit.ts b/src/api/limit.ts
new file mode 100644
--- /dev/null
+++ b/src/api/limit.ts
@@ -0,0 +1,12 @@
+export function allow(bucket: Bucket, now: number) {
+  const refill = Math.floor((now - bucket.at) / bucket.every);
+  bucket.tokens = Math.min(bucket.size, bucket.tokens + refill);
+  bucket.at = now;
+  if (bucket.tokens === 0) return false;
+  bucket.tokens -= 1;
+  return true;
+}
diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml
--- a/pnpm-lock.yaml
+++ b/pnpm-lock.yaml
@@ -1,2 +1,3 @@
 lockfileVersion: 9
+extra: 1
`;

const RANGE: BranchRange = {
  base: 'origin/main',
  commits: COMMITS,
  files: [
    { path: 'src/api/limit.ts', added: 12, removed: 0, binary: false },
    { path: 'src/api/server.ts', added: 6, removed: 2, binary: false },
    { path: 'pnpm-lock.yaml', added: 1, removed: 0, binary: false }
  ],
  patch: PATCH,
  truncated: false
};

const TEMPLATE: PrTemplate = {
  name: 'pull_request_template',
  path: '.github/pull_request_template.md',
  isDefault: true,
  body: '## Summary\n\n## Why\n\n## How to test\n\n- [ ] Tests added or updated\n- [ ] Docs updated\n'
};

const PEOPLE: RequestPerson[] = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Ada Lovelace', username: 'ada@example.com' },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Grace Hopper',
    username: 'grace@example.com'
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Linus Torvalds',
    username: 'linus@example.com'
  }
];

const CONTEXTS: Record<Kind, PrContext> = {
  azure: {
    instanceId: FIXTURE_INSTANCE_ID,
    kind: 'azure',
    projectPath: 'Shop/web',
    defaultBranch: 'main',
    sourceBranch: 'feat/1242-rate-limit',
    branches: ['main', 'develop', 'release/1.4', 'feat/1242-rate-limit'],
    online: true,
    me: ME
  },
  github: {
    instanceId: FIXTURE_INSTANCE_ID + 1,
    kind: 'github',
    projectPath: 'acme/web',
    defaultBranch: 'main',
    sourceBranch: 'feat/1242-rate-limit',
    branches: ['main', 'develop', 'feat/1242-rate-limit'],
    online: true,
    me: 'sam'
  },
  gitlab: {
    instanceId: FIXTURE_INSTANCE_ID + 2,
    kind: 'gitlab',
    projectPath: 'acme/web',
    defaultBranch: 'main',
    sourceBranch: 'feat/1242-rate-limit',
    branches: ['main', 'develop', 'feat/1242-rate-limit'],
    online: true,
    me: 'sam'
  }
};

/** The extra connected accounts of the other hosts, so the dialog can find its account. */
export function prInstances(): Instance[] {
  const kind = kindOf();
  if (kind === 'azure') return [];
  return [
    {
      id: CONTEXTS[kind].instanceId,
      kind,
      baseUrl: kind === 'github' ? 'https://github.com' : 'https://gitlab.example.com',
      version: '',
      username: 'sam',
      name: 'Sam Rivera',
      avatarUrl: null,
      caPath: null,
      pollFocusedSecs: 0,
      pollBackgroundSecs: 0
    }
  ];
}

const reply = JSON.stringify({
  title: 'Rate limit the public API per token',
  description:
    '## Summary\nAdds a token bucket so each API token is limited. Requests over the limit get a 429 with a Retry-After header.\n\n## Why\nOne noisy client was slowing the API for everyone.\n\n## How to test\n- [ ] Tests added or updated\n- [ ] Docs updated\n\nN/A: no tests were shown in this change.'
});

/** Answers the commands of the create pull request dialog. Anything else is left to the rest of the mock. */
export function prFixtures(command: string, payload: Record<string, unknown>): unknown {
  const kind = kindOf();
  switch (command) {
    case 'get_pr_context':
      return CONTEXTS[kind];
    case 'list_remote_branches':
      return CONTEXTS[kind].branches
        .concat(['hotfix/login'])
        .filter((name) => name.includes(String(payload.query ?? '')));
    case 'get_pr_templates':
      return [
        TEMPLATE,
        {
          ...TEMPLATE,
          name: 'bugfix',
          path: '.github/PULL_REQUEST_TEMPLATE/bugfix.md',
          isDefault: false,
          body: '## Bug\n\n## Fix\n'
        }
      ];
    case 'get_branch_range':
      return RANGE;
    case 'search_request_people':
      return PEOPLE.filter((person) =>
        person.name.toLowerCase().includes(String(payload.query ?? '').toLowerCase())
      );
    case 'list_request_labels':
      return [
        { name: 'bug', color: '#d73a4a' },
        { name: 'api', color: '#0075ca' },
        { name: 'needs docs', color: '#fbca04' }
      ];
    case 'find_existing_request':
      return null;
    case 'create_merge_request': {
      const created: CreatedRequest = {
        warnings: [],
        row: {
          instanceId: CONTEXTS[kind].instanceId,
          projectId: 7777,
          iid: 311,
          title: 'Rate limit the public API per token',
          projectPath: CONTEXTS[kind].projectPath,
          author: { id: 1, name: 'Sam Rivera', username: ME, avatarUrl: null },
          sourceBranch: 'feat/1242-rate-limit',
          targetBranch: 'main',
          draft: false,
          hasConflicts: false,
          comments: 0,
          webUrl: 'https://example.com/pull/311',
          updatedAt: '2026-10-02T09:00:00Z',
          reason: 'mine',
          reviewing: false,
          mentioned: false,
          headSha: 'abc1234'
        }
      };
      return created;
    }
    case 'ai_complete_json':
      return String(payload.system ?? '').includes('pull request')
        ? { text: reply, mode: 'tool', retried: false }
        : NOT_PR;
    case 'ai_complete':
      return NOT_PR;
    default:
      return NOT_PR;
  }
}
