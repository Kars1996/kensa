import type {
  DeletedIssue,
  Field,
  Issue,
  IssueComment,
  IssueDetail,
  IssueEvent,
  IssueFilter,
  IssueLabel,
  IssueOptions,
  IssuePage,
  IssuePatch,
  IssuePerson,
  IssueState,
  KindStates,
  LinkedRequest,
  MergeRequestRow,
  NewIssue
} from '@/lib/bindings.gen';

/** Made-up issues for development builds, so the screens can be built before a host answers. */
export const FIXTURE_INSTANCE_ID = 9001;

const ME: IssuePerson = {
  id: 'p-me',
  name: 'Sam Rivera',
  username: 'sam.rivera@example.com',
  avatarUrl: null
};

const PEOPLE: IssuePerson[] = [
  ME,
  { id: 'p-ana', name: 'Ana Okafor', username: 'ana.okafor@example.com', avatarUrl: null },
  { id: 'p-li', name: 'Li Wei', username: 'li.wei@example.com', avatarUrl: null },
  { id: 'p-tom', name: 'Tomás Herrera', username: 'tomas.herrera@example.com', avatarUrl: null },
  { id: 'p-mia', name: 'Mia Johansson', username: 'mia.johansson@example.com', avatarUrl: null },
  { id: 'p-dev', name: 'Dev Patel', username: 'dev.patel@example.com', avatarUrl: null },
  { id: 'p-iris', name: 'Iris Novak', username: 'iris.novak@example.com', avatarUrl: null }
];

const LABELS: IssueLabel[] = [
  { name: 'bug', color: '#ef6b73' },
  { name: 'feature', color: '#6ea8f7' },
  { name: 'tech debt', color: '#b794f4' },
  { name: 'design', color: '#f2b46b' },
  { name: 'security', color: '#ff8156' },
  { name: 'performance', color: '#5cc98a' },
  { name: 'docs', color: '#85837d' },
  { name: 'customer', color: '#4fd1c5' }
];

const STATES: IssueState[] = [
  { name: 'New', category: 'backlog' },
  { name: 'Approved', category: 'todo' },
  { name: 'Committed', category: 'todo' },
  { name: 'Active', category: 'started' },
  { name: 'In Review', category: 'started' },
  { name: 'Resolved', category: 'done' },
  { name: 'Closed', category: 'done' },
  { name: 'Removed', category: 'canceled' }
];

const PROJECTS = ['Platform', 'Mobile'];
const KINDS = ['Bug', 'Task', 'User Story', 'Feature', 'Epic'];

const names = (...wanted: string[]) =>
  wanted.map((name) => STATES.find((state) => state.name === name)!);

/** Each kind has its own states, as on the host: a bug is never "Approved", a task never "In Review". */
const STATES_BY_KIND: KindStates[] = [
  { kind: 'Bug', states: names('New', 'Active', 'Resolved', 'Closed') },
  { kind: 'Task', states: names('New', 'Active', 'Closed', 'Removed') },
  { kind: 'Epic', states: names('New', 'Active', 'Closed', 'Removed') },
  { kind: 'Feature', states: names('New', 'Active', 'Resolved', 'Closed', 'Removed') },
  {
    kind: 'User Story',
    states: names(
      'New',
      'Approved',
      'Committed',
      'Active',
      'In Review',
      'Resolved',
      'Closed',
      'Removed'
    )
  }
];

const statesOf = (kind: string) =>
  STATES_BY_KIND.find((entry) => entry.kind === kind)?.states ?? STATES;
const ITERATIONS = ['Sprint 41', 'Sprint 42', 'Sprint 43'];

// Title, kind, label names, project index.
const SEEDS: Array<[string, string, string[], number]> = [
  ['Login redirect loops when the session cookie expires', 'Bug', ['bug', 'security'], 0],
  ['Add SSO sign-in with Microsoft Entra ID', 'User Story', ['feature', 'customer'], 0],
  ['Invoice PDF cuts off the last line item', 'Bug', ['bug', 'customer'], 0],
  ['Move the nightly export job to the new queue', 'Task', ['tech debt'], 0],
  ['Search results flicker while typing quickly', 'Bug', ['bug', 'performance'], 0],
  ['Dark mode contrast on the settings tabs', 'Task', ['design'], 1],
  ['Rate limit the public API per token', 'User Story', ['feature', 'security'], 0],
  ['Upgrade React Native to the latest stable', 'Task', ['tech debt'], 1],
  ['Crash on launch with biometrics turned off', 'Bug', ['bug'], 1],
  ['Offline mode for the order list', 'User Story', ['feature'], 1],
  ['Write the migration guide for the v3 API', 'Task', ['docs'], 0],
  ['Slow dashboard on accounts with 10k+ orders', 'Bug', ['performance', 'customer'], 0],
  ['Replace the hand-rolled date picker', 'Task', ['tech debt', 'design'], 0],
  ['Push notifications arrive twice on Android 14', 'Bug', ['bug'], 1],
  ['Audit log for admin actions', 'User Story', ['feature', 'security'], 0],
  ['Remove unused feature flags from the checkout', 'Task', ['tech debt'], 0],
  ['Empty state for the team members page', 'Task', ['design'], 0],
  ['Tooltips are cut off inside modals', 'Bug', ['bug', 'design'], 0],
  ['Support CSV import with semicolons', 'User Story', ['feature', 'customer'], 0],
  ['Memory leak in the websocket reconnect handler', 'Bug', ['bug', 'performance'], 0],
  ['Add retry with backoff to the webhook sender', 'Task', ['tech debt'], 0],
  ['Face ID prompt shows the wrong app name', 'Bug', ['bug'], 1],
  ['Reduce the cold start time below two seconds', 'User Story', ['performance'], 1],
  ['Document the release checklist', 'Task', ['docs'], 0],
  ['Pin the CI base image by digest', 'Task', ['security', 'tech debt'], 0],
  ['Session timeout warning before logging out', 'User Story', ['feature', 'design'], 0],
  ['Duplicate customers after a merge', 'Bug', ['bug', 'customer'], 0],
  ['Show the billing period on the receipt', 'Task', ['feature'], 0],
  ['Keyboard focus is lost after closing the drawer', 'Bug', ['bug', 'design'], 0],
  ['Dependency scan flags lodash in the admin app', 'Task', ['security'], 0],
  ['Tablet layout for the inventory screen', 'User Story', ['design', 'feature'], 1],
  ['Typo in the password reset email', 'Bug', ['docs'], 0],
  ['Cache the permissions lookup per request', 'Task', ['performance'], 0],
  ['Bulk edit for tags on the product list', 'User Story', ['feature'], 0],
  ['Spinner never stops when the network drops', 'Bug', ['bug'], 1],
  ['Split the monolith build into two pipelines', 'Task', ['tech debt'], 0],
  ['Localise dates in the exported reports', 'Task', ['feature', 'customer'], 0],
  ['Wrong total when a discount and tax both apply', 'Bug', ['bug', 'customer'], 0],
  ['Add a health endpoint for the worker pool', 'Task', ['tech debt'], 0],
  ['Settings page forgets the last open tab', 'Bug', ['bug'], 0],
  ['Accessibility pass on the onboarding flow', 'Task', ['design'], 1],
  ['Encrypt the local cache on shared devices', 'User Story', ['security', 'feature'], 1],
  ['Role based access for the reports area', 'User Story', ['feature', 'security'], 0],
  ['Fix flaky checkout test on CI', 'Bug', ['tech debt'], 0],
  ['Table headers overlap on narrow screens', 'Bug', ['bug', 'design'], 0],
  ['Add pagination to the activity feed', 'Task', ['performance'], 0],
  ['Retire the legacy SOAP integration', 'Task', ['tech debt'], 0],
  ['Let admins export their data on request', 'User Story', ['feature', 'security'], 0],
  ['Image upload fails for HEIC files', 'Bug', ['bug', 'customer'], 1],
  ['Update the screenshots in the help centre', 'Task', ['docs'], 0],
  ['Stop polling when the window is hidden', 'Task', ['performance'], 0],
  ['Provision the staging database with seed data', 'Task', ['tech debt'], 0],
  ['Magic link emails land in spam for one provider', 'Bug', ['bug', 'customer'], 0],
  ['Swipe to archive in the mobile inbox', 'User Story', ['feature', 'design'], 1],
  ['Rotate the signing keys without downtime', 'Task', ['security'], 0],
  ['Order status badge uses the wrong colour', 'Bug', ['design'], 0],
  ['Reuse one HTTP client across the services', 'Task', ['performance', 'tech debt'], 0],
  ['Wrong currency symbol on the Swiss storefront', 'Bug', ['bug', 'customer'], 0],
  ['Show a diff when an order is edited', 'User Story', ['feature'], 0],
  ['Clean up the old marketing banner assets', 'Task', ['design'], 0],
  ['Handle leap days in the subscription renewals', 'Bug', ['bug'], 0],
  // The last seven are the top of the tree: three epics, then four features that sit under them.
  ['Customer onboarding revamp', 'Epic', ['feature', 'customer'], 0],
  ['Platform security hardening', 'Epic', ['security'], 0],
  ['Mobile offline first', 'Epic', ['feature'], 1],
  ['Self-serve sign-up', 'Feature', ['feature', 'customer'], 0],
  ['Access control', 'Feature', ['security'], 0],
  ['Reliability and performance', 'Feature', ['performance'], 0],
  ['Offline order list', 'Feature', ['feature'], 1]
];

const TREE_TOP = 7;
const EPICS = 3;
const idAt = (index: number) => 1200 + index * 7;

/** The parent of a sample row: features sit under epics, the rest under a feature, a few under none. */
function parentOf(index: number, project: number): number | null {
  const base = SEEDS.length - TREE_TOP;
  if (index < base) {
    if (index % 4 === 0) return null;
    const feature = project === 1 ? 3 : index % 3;
    return idAt(base + EPICS + feature);
  }
  if (index < base + EPICS) return null;
  return idAt(base + ((index - base - EPICS) % EPICS));
}

const DAY = 86_400_000;

/** A small seeded generator so the sample data is the same on every start. */
function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

const pickState = (random: () => number): IssueState => {
  const roll = random();
  if (roll < 0.14) return STATES[0];
  if (roll < 0.3) return STATES[1];
  if (roll < 0.38) return STATES[2];
  if (roll < 0.56) return STATES[3];
  if (roll < 0.64) return STATES[4];
  if (roll < 0.76) return STATES[5];
  if (roll < 0.94) return STATES[6];
  return STATES[7];
};

type Fixture = {
  issue: Issue;
  description: string;
  comments: IssueComment[];
  events: IssueEvent[];
};

let store: Fixture[] | null = null;
let nextId = 2000;

function build(): Fixture[] {
  const random = seeded(41);
  const now = Date.now();
  return SEEDS.map(([title, kind, labelNames, project], index) => {
    const id = idAt(index);
    const state = pickState(random);
    const person = random() < 0.12 ? null : PEOPLE[Math.floor(random() * PEOPLE.length)];
    const priority = random() < 0.25 ? 0 : 1 + Math.floor(random() * 4);
    const created = now - (3 + random() * 60) * DAY;
    const updated = now - random() * random() * 20 * DAY;
    const parent = parentOf(index, project);
    const issue: Issue = {
      instanceId: FIXTURE_INSTANCE_ID,
      project: PROJECTS[project],
      id,
      key: `#${id}`,
      title,
      state: statesOf(kind).some((item) => item.name === state.name)
        ? state.name
        : statesOf(kind)[0].name,
      category: state.category,
      priority,
      kind,
      assignee: person,
      labels: labelNames.map((name) => LABELS.find((label) => label.name === name)!),
      iteration: random() < 0.3 ? null : ITERATIONS[Math.floor(random() * ITERATIONS.length)],
      parentId: parent,
      estimate: random() < 0.35 ? null : [1, 2, 3, 5, 8][Math.floor(random() * 5)],
      commentCount: 0,
      childCount: null,
      linkedRequests: requestIdsFor(id).length,
      requestIds: requestIdsFor(id),
      requestState: requestIdsFor(id).length > 0 ? 'unknown' : 'none',
      createdAt: new Date(created).toISOString(),
      updatedAt: new Date(Math.max(created, updated)).toISOString(),
      webUrl: `https://dev.azure.com/example/${PROJECTS[project]}/_workitems/edit/${id}`
    };
    const author = PEOPLE[Math.floor(random() * PEOPLE.length)];
    const comments: IssueComment[] =
      random() < 0.6
        ? [
            {
              id: `c-${id}-1`,
              author,
              body: 'I can reproduce this on the latest build. Attaching what I found in the logs.',
              createdAt: new Date(created + DAY).toISOString(),
              edited: false
            },
            {
              id: `c-${id}-2`,
              // Some are the signed-in person's own, so Edit and Delete can be tried.
              author: id % 2 === 0 ? ME : PEOPLE[(PEOPLE.indexOf(author) + 2) % PEOPLE.length],
              body: 'Looking at it now. My guess is the **cache** is not cleared on sign-out.\n\n- check the retry path\n- add a regression test',
              createdAt: new Date(created + 2 * DAY).toISOString(),
              edited: random() < 0.3
            }
          ]
        : [];
    // The state the row ended in decides its category, so a kind that lacks the drawn state still agrees.
    const settled = statesOf(kind).find((item) => item.name === issue.state) ?? state;
    issue.category = settled.category;
    issue.commentCount = comments.length;
    const events: IssueEvent[] = [
      {
        id: `e-${id}-1`,
        actor: author,
        at: new Date(created + DAY / 2).toISOString(),
        change: { field: 'state', from: 'New', to: 'Active' }
      },
      {
        id: `e-${id}-2`,
        actor: author,
        at: new Date(created + 2.5 * DAY).toISOString(),
        change: { field: 'labels', added: [labelNames[0]], removed: [] }
      },
      {
        id: `e-${id}-3`,
        actor: author,
        at: new Date(created + 3 * DAY).toISOString(),
        change: { field: 'assignee', from: null, to: person }
      },
      {
        id: `e-${id}-4`,
        actor: PEOPLE[1],
        at: new Date(created + 3.5 * DAY).toISOString(),
        change: { field: 'priority', from: 3, to: 2 }
      },
      {
        id: `e-${id}-5`,
        actor: PEOPLE[1],
        at: new Date(Math.max(created, updated)).toISOString(),
        change: { field: 'state', from: 'Active', to: issue.state }
      }
    ];
    const description = `## Summary\n\n${title}.\n\n### Steps\n\n1. Open the app\n2. Do the thing\n3. Watch it fail\n\n### Expected\n\nIt works. See \`config.ts\` for the relevant switch.\n`;
    return { issue, description, comments, events };
  });
}

const rows = () => (store ??= build());

/** The made-up pull requests the sample issues link to. 311 and 330 are finished. 400 is in the inbox. */
const SAMPLE_REQUESTS: Record<
  number,
  Pick<LinkedRequest, 'title' | 'repo' | 'state' | 'author' | 'draft'>
> = {
  311: {
    title: 'Fix the login retry',
    repo: 'Platform/api',
    state: 'merged',
    author: 'Ana Okafor',
    draft: false
  },
  330: {
    title: 'Try a new cache',
    repo: 'Platform/api',
    state: 'closed',
    author: 'Li Wei',
    draft: false
  },
  400: {
    title: 'Add retry to the sync worker',
    repo: 'Shop/web',
    state: 'open',
    author: 'Sam Rivera',
    draft: false
  },
  401: {
    title: 'Drop the old export',
    repo: 'Shop/web',
    state: 'closed',
    author: 'Mia Johansson',
    draft: true
  }
};

const requestIdsFor = (id: number) => [
  ...(id % 4 === 0 ? [311] : []),
  ...(id % 3 === 0 ? [400, 401] : []),
  ...(id % 5 === 0 ? [330] : [])
];

const sampleRequest = (iid: number): LinkedRequest => {
  const known = SAMPLE_REQUESTS[iid] ?? {
    title: `Pull request ${iid}`,
    repo: 'Shop/web',
    state: 'open' as const,
    author: ME.name,
    draft: false
  };
  return {
    instanceId: FIXTURE_INSTANCE_ID,
    projectId: 7777,
    iid,
    webUrl: `https://dev.azure.com/example/Shop/_git/web/pullrequest/${iid}`,
    reviewers: { approved: iid % 2, rejected: 0, waiting: 1 },
    ...known
  };
};

const wait = <T>(value: T, ms = 140) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function inScope(issue: Issue, scope: IssueFilter['scope']) {
  if (scope === 'assigned') return issue.assignee?.id === ME.id;
  if (scope === 'created') return issue.id % 3 === 0;
  if (scope === 'sprint') return issue.iteration === ITERATIONS[1];
  if (scope === 'recent') return Date.now() - Date.parse(issue.updatedAt) < 7 * DAY;
  return true;
}

/** The sample list pages at this size, so "Load more" can be tried with a short list. */
const SAMPLE_PAGE = 24;

/** When the sample list was last "read from the host". The first answer is a few minutes old. */
let savedAt = Date.now() - 4 * 60_000;

/** Adding `?offline` to the address makes every refresh fail, to see the saved-list hint. */
const offline = () => new URLSearchParams(window.location.search).has('offline');

/** Adding `?partial` to the address makes the related items of an issue fail to load. */
const partial = () => new URLSearchParams(window.location.search).has('partial');

function matches(issue: Issue, filter: IssueFilter) {
  const query = filter.query?.trim().toLowerCase() ?? '';
  return (
    inScope(issue, filter.scope) &&
    (filter.includeClosed || !['done', 'canceled'].includes(issue.category)) &&
    (!filter.project || issue.project === filter.project) &&
    (filter.states.length === 0 || filter.states.includes(issue.state)) &&
    (filter.assignees.length === 0 || filter.assignees.includes(issue.assignee?.username ?? '')) &&
    (filter.labels.length === 0 ||
      issue.labels.some((label) => filter.labels.includes(label.name))) &&
    (filter.priorities.length === 0 || filter.priorities.includes(issue.priority)) &&
    (!query || issue.title.toLowerCase().includes(query))
  );
}

function page(filter: IssueFilter): IssuePage {
  const matching = rows()
    .map((row) => row.issue)
    .filter((issue) => matches(issue, filter));
  const size = Math.min(filter.limit || SAMPLE_PAGE, SAMPLE_PAGE);
  return {
    issues: matching.slice(filter.offset, filter.offset + size),
    total: matching.length,
    me: ME,
    fetchedAt: savedAt
  };
}

/** The saved list: it answers at once, with the time of its last refresh. */
export const fixtureList = (filter: IssueFilter) => wait(clone(page(filter)), 40);

const fail = (ms: number) =>
  new Promise<never>((_resolve, reject) =>
    setTimeout(
      () =>
        reject({ code: 'network', message: 'Could not reach Azure DevOps. Check your network.' }),
      ms
    )
  );

export function fixtureRefreshList(filter: IssueFilter) {
  if (offline()) return fail(300);
  savedAt = Date.now();
  return wait(clone(page(filter)), 300);
}

// What the issue pages show as linked pull requests. A link made on screen replaces the made-up ones.
const linkedRequests = new Map<number, LinkedRequest[]>();

const requestsOf = (row: Fixture): LinkedRequest[] =>
  linkedRequests.get(row.issue.id) ?? row.issue.requestIds.map(sampleRequest);

/** Keep the count and the ids of a row in step with the requests that were linked on screen. */
function syncRequests(issueId: number, list: LinkedRequest[]) {
  const issue = find(issueId).issue;
  issue.requestIds = list.map((item) => item.iid);
  issue.linkedRequests = list.length;
}

function detailOf(row: Fixture): IssueDetail {
  const all = rows();
  return {
    issue: {
      ...row.issue,
      childCount: all.filter((other) => other.issue.parentId === row.issue.id).length,
      requestState: summarize(requestsOf(row).map((item) => item.state))
    },
    description: row.description,
    comments: row.comments,
    events: row.events,
    requests: requestsOf(row),
    commits:
      row.issue.id % 3 === 0
        ? [
            {
              sha: 'a41c9f2e7d3b58106c2f9d4e8b7a5c3d1e0f6a92',
              title: `Fix: ${row.issue.title}`,
              webUrl: 'https://dev.azure.com/example/Platform/_git/api/commit/a41c9f2e'
            }
          ]
        : [],
    children: all
      .filter((other) => other.issue.parentId === row.issue.id)
      .map((other) => other.issue),
    parent: all.find((other) => other.issue.id === row.issue.parentId)?.issue ?? null,
    states: statesOf(row.issue.kind),
    me: ME,
    partial: partial(),
    fetchedAt: savedAt
  };
}

const find = (id: number) => {
  const row = rows().find((item) => item.issue.id === id);
  if (!row) throw { code: 'notFound', message: `issue ${id}` };
  return row;
};

export const fixtureGet = (id: number) => wait(clone(detailOf(find(id))), 40);

export function fixtureRefreshDetail(id: number) {
  if (offline()) return fail(300);
  savedAt = Date.now();
  return wait(clone(detailOf(find(id))), 300);
}

/** One value of a field: kept, cleared to `empty`, or set. */
function applyField<T, V>(
  field: Field<T> | undefined,
  current: V,
  empty: V,
  set: (value: T) => V
): V {
  if (!field || field.op === 'keep') return current;
  return field.op === 'clear' ? empty : set(field.value);
}

export function fixtureUpdate(id: number, patch: IssuePatch) {
  const row = find(id);
  const issue = row.issue;
  if (patch.title) issue.title = patch.title;
  if (patch.description != null) row.description = patch.description;
  if (patch.state) {
    const state = statesOf(issue.kind).find((item) => item.name === patch.state);
    if (state) {
      issue.state = state.name;
      issue.category = state.category;
    }
  }
  issue.assignee = applyField(
    patch.assigneeId,
    issue.assignee,
    null,
    (personId) => PEOPLE.find((person) => person.id === personId) ?? null
  );
  issue.priority = applyField(patch.priority, issue.priority, 0, (value) => value);
  if (patch.labels) {
    issue.labels = patch.labels
      .map((name) => LABELS.find((label) => label.name === name))
      .filter((label): label is IssueLabel => label !== undefined);
  }
  issue.iteration = applyField(patch.iteration, issue.iteration, null, (value) => value);
  issue.estimate = applyField(patch.estimate, issue.estimate, null, (value) => value);
  issue.parentId = applyField(patch.parentId, issue.parentId, null, (value) => value);
  issue.updatedAt = new Date().toISOString();
  return wait(clone(detailOf(row)), 220);
}

export function fixtureComment(id: number, body: string) {
  const row = find(id);
  const comment: IssueComment = {
    id: `c-${id}-${row.comments.length + 1}`,
    author: ME,
    body,
    createdAt: new Date().toISOString(),
    edited: false
  };
  row.comments.push(comment);
  row.issue.commentCount = row.comments.length;
  return wait(clone(comment));
}

export function fixtureEditComment(id: number, commentId: string, body: string) {
  const comment = find(id).comments.find((item) => item.id === commentId);
  if (!comment) throw { code: 'notFound', message: `comment ${commentId}` };
  comment.body = body;
  comment.edited = true;
  return wait(clone(comment));
}

export function fixtureDeleteComment(id: number, commentId: string) {
  const row = find(id);
  row.comments = row.comments.filter((item) => item.id !== commentId);
  row.issue.commentCount = row.comments.length;
  return wait(null);
}

/** A sample file "upload": the picture or link points at a made-up address on the sample host. */
export function fixtureUpload(fileName: string) {
  const url = `https://dev.azure.com/example/_apis/wit/attachments/sample/${encodeURIComponent(fileName)}`;
  const picture = /\.(png|jpe?g|gif|webp|svg)$/i.test(fileName);
  return wait({
    alt: fileName,
    url,
    markdown: picture ? `![${fileName}](${url})` : `[${fileName}](${url})`
  });
}

export function fixtureCreate(issue: NewIssue) {
  const id = nextId++;
  const kindStates = statesOf(issue.kind);
  const start = kindStates.find((state) => state.name === issue.state) ?? kindStates[0];
  const created: Issue = {
    instanceId: FIXTURE_INSTANCE_ID,
    project: issue.project,
    id,
    key: `#${id}`,
    title: issue.title,
    state: start.name,
    category: start.category,
    priority: issue.priority ?? 0,
    kind: issue.kind,
    assignee: PEOPLE.find((person) => person.id === issue.assigneeId) ?? null,
    labels: issue.labels
      .map((name) => LABELS.find((label) => label.name === name))
      .filter((label): label is IssueLabel => label !== undefined),
    iteration: issue.iteration ?? null,
    parentId: issue.parentId ?? null,
    estimate: null,
    commentCount: 0,
    childCount: null,
    linkedRequests: 0,
    requestIds: [],
    requestState: 'none',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    webUrl: `https://dev.azure.com/example/${issue.project}/_workitems/edit/${id}`
  };
  rows().unshift({ issue: created, description: issue.description, comments: [], events: [] });
  return wait(clone(created), 260);
}

export const fixtureOptions = (): Promise<IssueOptions> =>
  wait({
    projects: PROJECTS,
    kinds: KINDS,
    statesByKind: STATES_BY_KIND,
    people: PEOPLE,
    labels: LABELS,
    iterations: ITERATIONS
  });

export const FIXTURE_ME = ME;

// Which issues each request links to, by `projectId:iid`. A request nobody linked yet starts with
// the first issue linked, so the card has something to show.
const requestLinks = new Map<string, number[]>();

const requestKey = (projectId: number, iid: number) => `${projectId}:${iid}`;

const linkedIds = (projectId: number, iid: number) =>
  requestLinks.get(requestKey(projectId, iid)) ?? [rows()[0].issue.id];

const issuesOf = (ids: number[]) =>
  rows()
    .map((row) => row.issue)
    .filter((issue) => ids.includes(issue.id));

export const fixtureRequestIssues = (projectId: number, iid: number) =>
  wait(clone(issuesOf(linkedIds(projectId, iid))));

/** The second issue stands in for a number the description names. */
export function fixtureSuggestions(projectId: number, iid: number) {
  const suggested = rows()[1].issue;
  const linked = linkedIds(projectId, iid);
  return wait(clone(linked.includes(suggested.id) ? [] : [suggested]));
}

export function fixtureLinkRequest(
  projectId: number,
  iid: number,
  issueId: number,
  request?: LinkedRequest
) {
  if (request) {
    const others = requestsOf(find(issueId)).filter(
      (item) => !(item.projectId === projectId && item.iid === iid)
    );
    linkedRequests.set(issueId, [...others, request]);
    syncRequests(issueId, [...others, request]);
  }
  const linked = linkedIds(projectId, iid);
  if (!linked.includes(issueId)) requestLinks.set(requestKey(projectId, iid), [...linked, issueId]);
  return wait(null);
}

export function fixtureUnlinkRequest(projectId: number, iid: number, issueId: number) {
  const left = requestsOf(find(issueId)).filter(
    (item) => !(item.projectId === projectId && item.iid === iid)
  );
  linkedRequests.set(issueId, left);
  syncRequests(issueId, left);
  const linked = linkedIds(projectId, iid);
  requestLinks.set(
    requestKey(projectId, iid),
    linked.filter((id) => id !== issueId)
  );
  return wait(null);
}

// ---- links from commits and pull request search ----

const commitLinks = new Map<string, number[]>();

export const fixtureCommitIssues = (sha: string) =>
  wait(clone(issuesOf(commitLinks.get(sha) ?? [])));

export function fixtureLinkCommit(sha: string, issueId: number) {
  const linked = commitLinks.get(sha) ?? [];
  if (!linked.includes(issueId)) commitLinks.set(sha, [...linked, issueId]);
  return wait(null);
}

export function fixtureUnlinkCommit(sha: string, issueId: number) {
  commitLinks.set(
    sha,
    (commitLinks.get(sha) ?? []).filter((id) => id !== issueId)
  );
  return wait(null);
}

/** What a search on the host could answer: two requests that are not in the inbox. */
export function fixtureSearchRequests(query: string): Promise<MergeRequestRow[]> {
  const text = query.trim();
  const row = (iid: number, title: string, branch: string): MergeRequestRow => ({
    instanceId: FIXTURE_INSTANCE_ID,
    projectId: 7777,
    iid,
    title,
    projectPath: 'Shop/web',
    author: { id: 1, name: ME.name, username: ME.username, avatarUrl: null },
    sourceBranch: branch,
    targetBranch: 'main',
    draft: false,
    hasConflicts: false,
    comments: 0,
    webUrl: `https://dev.azure.com/example/Shop/_git/web/pullrequest/${iid}`,
    updatedAt: '2026-10-02T09:00:00Z',
    reason: '',
    reviewing: false,
    mentioned: false,
    headSha: ''
  });
  if (/^!?\d+$/.test(text)) {
    return wait([
      row(Number(text.replace('!', '')), `Pull request ${text.replace('!', '')}`, 'feat/lookup')
    ]);
  }
  return wait([
    row(311, `Older change about ${text}`, 'feat/older'),
    row(298, `Another change about ${text}`, 'fix/another')
  ]);
}

// ---- delete, restore and pull request status ----

const summarize = (states: LinkedRequest['state'][]): Issue['requestState'] => {
  if (states.length === 0) return 'none';
  if (states.includes('open')) return 'open';
  return states.includes('merged') ? 'merged' : 'closed';
};

/** Adding `?failDelete` to the address makes every delete fail, to see the row come back. */
const failDelete = () => new URLSearchParams(window.location.search).has('failDelete');

/** The recycle bin. The first two were deleted before, so the Recently deleted view has rows. */
const bin: Array<{ meta: DeletedIssue; fixture: Fixture | null }> = [
  {
    fixture: null,
    meta: {
      instanceId: FIXTURE_INSTANCE_ID,
      project: PROJECTS[0],
      id: 1111,
      key: '#1111',
      title: 'Old export crashes on empty rows',
      kind: 'Bug',
      deletedBy: ME.name,
      deletedAt: new Date(Date.now() - 2 * DAY).toISOString()
    }
  },
  {
    fixture: null,
    meta: {
      instanceId: FIXTURE_INSTANCE_ID,
      project: PROJECTS[1],
      id: 1112,
      key: '#1112',
      title: 'Spike: try the new queue',
      kind: 'Task',
      deletedBy: 'Ana Okafor',
      deletedAt: new Date(Date.now() - 5 * DAY).toISOString()
    }
  }
];

export function fixtureDelete(id: number, destroy: boolean) {
  if (failDelete()) return fail(400);
  const all = rows();
  const at = all.findIndex((item) => item.issue.id === id);
  if (at < 0) throw { code: 'notFound', message: `issue ${id}` };
  const [row] = all.splice(at, 1);
  for (const other of all) if (other.issue.parentId === id) other.issue.parentId = null;
  if (!destroy) {
    bin.unshift({
      fixture: row,
      meta: {
        instanceId: FIXTURE_INSTANCE_ID,
        project: row.issue.project,
        id,
        key: row.issue.key,
        title: row.issue.title,
        kind: row.issue.kind,
        deletedBy: ME.name,
        deletedAt: new Date().toISOString()
      }
    });
  }
  return wait(null, 260);
}

export function fixtureDestroy(id: number) {
  const at = bin.findIndex((item) => item.meta.id === id);
  if (at >= 0) bin.splice(at, 1);
  return wait(null, 200);
}

export function fixtureRestore(id: number) {
  const at = bin.findIndex((item) => item.meta.id === id);
  if (at < 0) throw { code: 'notFound', message: `issue ${id}` };
  const [entry] = bin.splice(at, 1);
  const row = entry.fixture ?? {
    issue: {
      ...rows()[0].issue,
      id,
      key: entry.meta.key,
      title: entry.meta.title,
      kind: entry.meta.kind,
      project: entry.meta.project,
      parentId: null,
      linkedRequests: 0,
      requestIds: [],
      requestState: 'none' as const
    },
    description: '',
    comments: [],
    events: []
  };
  rows().unshift(row);
  return wait(clone(row.issue), 260);
}

export const fixtureListDeleted = () => wait(clone(bin.map((item) => item.meta)), 200);

/** The status of some pull requests, as the host would answer. */
export const fixtureLoadRequests = (ids: number[]) => wait(clone(ids.map(sampleRequest)), 500);
