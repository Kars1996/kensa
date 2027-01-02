import type {
  Discussion,
  Instance,
  MergeRequestDetail,
  Note,
  Person,
  RequestPerson,
  ReviewerVote
} from '@/lib/bindings.gen';
import { NOT_HANDLED } from '@/lib/dev-mock-checks';
import { FIXTURE_INSTANCE_ID } from '@/lib/issues-fixtures/data';

/**
 * Development only. In the `?fixtures` browser mode, three request pages on the three hosts, so the
 * reviewer, assignee and label panels can be tried without a Tauri core, and three pages that fail:
 *
 * - `/mr/9001/7777/311`  Azure DevOps: required and optional reviewers, no assignees.
 * - `/mr/9002/7777/501`  GitHub: requested reviewers, an approval, a rejection, activity to sort.
 * - `/mr/9003/7777/601`  GitLab: reviewers, assignees, labels and a milestone.
 * - `/mr/9002/7777/999`  a reply the core could not read.
 * - `/mr/9001/7777/998`  a 404.
 * - `/mr/9003/7777/997`  loads, with two warnings.
 */

const AZURE = FIXTURE_INSTANCE_ID;
const GITHUB = FIXTURE_INSTANCE_ID + 1;
const GITLAB = FIXTURE_INSTANCE_ID + 2;
const LATENCY_MS = 500;

const instance = (id: number, kind: Instance['kind'], baseUrl: string): Instance => ({
  id,
  kind,
  baseUrl,
  version: '',
  username: kind === 'azure' ? 'sam.rivera@example.com' : 'sam',
  name: 'Sam Rivera',
  avatarUrl: null,
  caPath: null,
  pollFocusedSecs: 0,
  pollBackgroundSecs: 0
});

function reviewInstances(): Instance[] {
  return [
    instance(AZURE, 'azure', 'https://dev.azure.com/example'),
    instance(GITHUB, 'github', 'https://github.com'),
    instance(GITLAB, 'gitlab', 'https://gitlab.example.com')
  ];
}

const person = (id: number, name: string, username: string): Person => ({
  id,
  name,
  username,
  avatarUrl: null
});

const ADA = person(2, 'Ada Lovelace', 'ada@example.com');
const GRACE = person(3, 'Grace Hopper', 'grace@example.com');
const LINUS = person(4, 'Linus Torvalds', 'linus@example.com');
const SAM = person(1, 'Sam Rivera', 'sam');

const PEOPLE: Record<number, RequestPerson[]> = {
  [AZURE]: [
    { id: '11111111-1111-4111-8111-111111111111', name: ADA.name, username: ADA.username },
    { id: '22222222-2222-4222-8222-222222222222', name: GRACE.name, username: GRACE.username },
    { id: '33333333-3333-4333-8333-333333333333', name: LINUS.name, username: LINUS.username }
  ],
  [GITHUB]: [
    { id: 'ada', name: 'ada', username: 'ada' },
    { id: 'grace', name: 'grace', username: 'grace' },
    { id: 'linus', name: 'linus', username: 'linus' },
    { id: 'sam', name: 'sam', username: 'sam' }
  ],
  [GITLAB]: [
    { id: '2', name: ADA.name, username: 'ada' },
    { id: '3', name: GRACE.name, username: 'grace' },
    { id: '4', name: LINUS.name, username: 'linus' }
  ]
};

function base(instanceId: number, iid: number, path: string, web: string): MergeRequestDetail {
  return {
    row: {
      instanceId,
      projectId: 7777,
      iid,
      title: 'Rate limit the public API',
      projectPath: path,
      author: instanceId === AZURE ? person(1, 'Sam Rivera', 'sam.rivera@example.com') : SAM,
      sourceBranch: 'feat/rate-limit',
      targetBranch: 'main',
      draft: false,
      hasConflicts: false,
      comments: 3,
      webUrl: web,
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
    description: 'Adds a limit per token.',
    state: 'opened',
    labels: [],
    reviewers: [],
    assignees: [],
    headSha: 'abc1234',
    mergeStatus: 'mergeable',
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
}

const vote = (
  who: Person,
  kind: ReviewerVote['vote'],
  required = false,
  team = false
): ReviewerVote => ({ person: who, vote: kind, required, team });

const requests = new Map<string, MergeRequestDetail>();
const key = (instanceId: number, iid: number) => `${instanceId}:${iid}`;

function seed() {
  const webTeam = person(9, 'Web team', 'vstfs:///Classification/TeamProject/shop-web');
  const azureVotes = [
    vote(ADA, 'approved', true),
    vote(GRACE, 'none'),
    vote(webTeam, 'none', true, true)
  ];
  requests.set(key(AZURE, 311), {
    ...base(AZURE, 311, 'Shop/web', 'https://dev.azure.com/example/Shop/_git/web/pullrequest/311'),
    labels: ['api'],
    reviewers: [ADA, GRACE],
    reviewerVotes: azureVotes,
    approvals: {
      approved: false,
      approvalsRequired: 2,
      approvalsLeft: 1,
      approvedBy: [ADA],
      userHasApproved: false,
      userCanApprove: true,
      rules: [
        {
          name: 'Minimum number of reviewers',
          kind: 'any_approver',
          approvalsRequired: 2,
          approvedBy: [ADA],
          eligible: [ADA, GRACE],
          approved: false
        },
        {
          name: 'Required reviewers',
          kind: 'regular',
          approvalsRequired: 1,
          approvedBy: [],
          eligible: [webTeam],
          approved: false
        }
      ]
    }
  });
  const githubVotes = [vote(GRACE, 'none'), vote(person(5, 'ada', 'ada'), 'approved')];
  requests.set(key(GITHUB, 501), {
    ...base(GITHUB, 501, 'acme/web', 'https://github.com/acme/web/pull/501'),
    labels: ['bug'],
    assignees: [SAM],
    reviewers: [person(3, 'grace', 'grace')],
    reviewerVotes: githubVotes.map((entry) => ({
      ...entry,
      person: { ...entry.person, name: entry.person.username }
    })),
    approvals: {
      approved: true,
      approvalsRequired: 1,
      approvalsLeft: 0,
      approvedBy: [person(5, 'ada', 'ada')],
      userHasApproved: false,
      userCanApprove: true,
      rules: []
    }
  });
  requests.set(key(GITLAB, 601), {
    ...base(GITLAB, 601, 'acme/web', 'https://gitlab.example.com/acme/web/-/merge_requests/601'),
    labels: ['api'],
    reviewers: [{ ...ADA, username: 'ada' }],
    milestone: { id: 1, title: '2026.4' },
    approvals: {
      approved: false,
      approvalsRequired: 1,
      approvalsLeft: 1,
      approvedBy: [],
      userHasApproved: false,
      userCanApprove: true,
      rules: []
    }
  });
  requests.set(key(GITLAB, 997), {
    ...base(GITLAB, 997, 'acme/web', 'https://gitlab.example.com/acme/web/-/merge_requests/997'),
    warnings: [
      'Approvals: GitLab sent an answer for projects/7777/merge_requests/997/approvals that Kensa could not read: invalid type: map, expected a sequence at line 1 column 120',
      'Approval rules: GitLab answered with 502 Bad Gateway.'
    ]
  });
}
seed();

const note = (id: number, body: string, at: string, system = false): Note => ({
  id,
  remoteId: String(id),
  author: id % 2 ? ADA : GRACE,
  body,
  createdAt: at,
  system,
  resolvable: !system,
  resolved: false,
  position: null,
  role: null
});

/** Activity of the GitHub and GitLab pages, oldest first, as a host lists it. */
function activity(): Discussion[] {
  const thread = (id: number, resolved: boolean, notes: Note[]): Discussion => ({
    id: String(id),
    resolvable: true,
    resolved,
    status: null,
    notes: notes.map((item) => ({ ...item, resolved }))
  });
  return [
    {
      id: '10',
      resolvable: false,
      resolved: false,
      status: null,
      notes: [note(10, 'added 2 commits', '2026-10-01T10:00:00Z', true)]
    },
    thread(11, false, [
      note(11, 'Should the limit be per token or per IP?', '2026-10-01T11:00:00Z'),
      note(13, 'Per token. IPs sit behind a proxy.', '2026-10-01T12:00:00Z'),
      note(15, 'Then a comment in the docs would help.', '2026-10-01T13:00:00Z')
    ]),
    {
      id: '12',
      resolvable: false,
      resolved: false,
      status: null,
      notes: [note(12, 'added the label ~api', '2026-10-01T14:00:00Z', true)]
    },
    thread(16, true, [
      note(17, 'Typo in the header name.', '2026-10-02T08:00:00Z'),
      note(18, 'Fixed.', '2026-10-02T08:30:00Z')
    ])
  ];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function copyOf(detail: MergeRequestDetail): MergeRequestDetail {
  return JSON.parse(JSON.stringify(detail)) as MergeRequestDetail;
}

function find(args: Record<string, unknown>) {
  return requests.get(key(Number(args.instanceId), Number(args.iid)));
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Answers the commands of the request page that these fixtures cover. */
export function reviewFixtures(command: string, args: Record<string, unknown>): unknown {
  const instanceId = Number(args.instanceId);
  const iid = Number(args.iid);
  switch (command) {
    case 'list_instances':
      return reviewInstances();
    case 'get_merge_request': {
      if (iid === 999) {
        return Promise.reject({
          code: 'network',
          message:
            'GitHub sent an answer for repos/acme/web/pulls/999 that Kensa could not read: invalid type: null, expected a string at line 1 column 2048'
        });
      }
      if (iid === 998) {
        return Promise.reject({
          code: 'notFound',
          message:
            'Azure DevOps did not find that (HTTP 404): TF401180: The requested pull request was not found.'
        });
      }
      const found = find(args);
      return found ? copyOf(found) : NOT_HANDLED;
    }
    case 'get_discussions':
      return instanceId === GITHUB || instanceId === GITLAB ? activity() : NOT_HANDLED;
    case 'search_request_people': {
      const needle = String(args.query ?? '').toLowerCase();
      return (PEOPLE[instanceId] ?? []).filter(
        (item) =>
          item.name.toLowerCase().includes(needle) || item.username.toLowerCase().includes(needle)
      );
    }
    case 'list_request_labels':
      return instanceId === AZURE
        ? []
        : [
            { name: 'bug', color: '#d73a4a' },
            { name: 'api', color: '#0075ca' },
            { name: 'needs docs', color: '#fbca04' }
          ];
    case 'change_reviewer':
    case 'change_assignee':
    case 'change_labels':
    case 'rerequest_review':
      return change(command, args);
    default:
      return NOT_HANDLED;
  }
}

async function change(command: string, args: Record<string, unknown>) {
  await sleep(LATENCY_MS);
  const found = find(args);
  if (!found) return NOT_HANDLED;
  const who = (args.person ?? {}) as { id?: string; username?: string };
  const username = String(who.username ?? args.username ?? '');
  if (username === 'linus' || username === LINUS.username) {
    // A refusal, so the rollback and the toast can be seen.
    return Promise.reject({
      code: 'network',
      message: 'The host refused: this person cannot review their own request.'
    });
  }
  if (command === 'rerequest_review') {
    found.reviewerVotes = found.reviewerVotes.map((entry) =>
      sameName(entry.person.username, username) ? { ...entry, vote: 'none' } : entry
    );
    return null;
  }
  if (command === 'change_labels') {
    found.labels = args.labels as string[];
  } else if (command === 'change_assignee') {
    const rest = found.assignees.filter((item) => !sameName(item.username, username));
    found.assignees = args.add ? [...rest, person(9, username, username)] : rest;
  } else {
    const action = String(args.action);
    const kept = found.reviewerVotes.filter((entry) => !sameName(entry.person.username, username));
    if (action === 'add') {
      const added = person(9, username, username);
      found.reviewers = [
        ...found.reviewers.filter((item) => !sameName(item.username, username)),
        added
      ];
      found.reviewerVotes = [...kept, vote(added, 'none', Boolean(args.required))];
    } else if (action === 'remove') {
      found.reviewers = found.reviewers.filter((item) => !sameName(item.username, username));
      found.reviewerVotes = kept;
    } else {
      found.reviewerVotes = found.reviewerVotes.map((entry) =>
        sameName(entry.person.username, username)
          ? { ...entry, required: Boolean(args.required) }
          : entry
      );
    }
  }
  return copyOf(found);
}
