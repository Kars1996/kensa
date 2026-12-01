import type {
  Issue,
  IssueComment,
  IssueDetail,
  IssueEvent,
  IssueFilter,
  IssueLabel,
  IssueOptions,
  IssuePatch,
  IssuePerson,
  IssueState,
  NewIssue,
  StatusCategory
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
const KINDS = ['Bug', 'Task', 'User Story'];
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
  ['Handle leap days in the subscription renewals', 'Bug', ['bug'], 0]
];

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
    const id = 1200 + index * 7;
    const state = pickState(random);
    const person = random() < 0.12 ? null : PEOPLE[Math.floor(random() * PEOPLE.length)];
    const priority = random() < 0.25 ? 0 : 1 + Math.floor(random() * 4);
    const created = now - (3 + random() * 60) * DAY;
    const updated = now - random() * random() * 20 * DAY;
    const parent = index > 8 && index % 9 === 0 ? 1200 + (index - 9) * 7 : null;
    const issue: Issue = {
      instanceId: FIXTURE_INSTANCE_ID,
      project: PROJECTS[project],
      id,
      key: `#${id}`,
      title,
      state: state.name,
      category: state.category,
      priority,
      kind,
      assignee: person,
      labels: labelNames.map((name) => LABELS.find((label) => label.name === name)!),
      iteration: random() < 0.3 ? null : ITERATIONS[Math.floor(random() * ITERATIONS.length)],
      parentId: parent,
      estimate: random() < 0.35 ? null : [1, 2, 3, 5, 8][Math.floor(random() * 5)],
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
              author: PEOPLE[(PEOPLE.indexOf(author) + 2) % PEOPLE.length],
              body: 'Looking at it now. My guess is the **cache** is not cleared on sign-out.\n\n- check the retry path\n- add a regression test',
              createdAt: new Date(created + 2 * DAY).toISOString(),
              edited: random() < 0.3
            }
          ]
        : [];
    const events: IssueEvent[] = [
      {
        id: `e-${id}-1`,
        actor: author,
        at: new Date(created + DAY / 2).toISOString(),
        field: 'state',
        from: 'New',
        to: 'Approved'
      },
      {
        id: `e-${id}-2`,
        actor: author,
        at: new Date(created + 3 * DAY).toISOString(),
        field: 'assignee',
        from: null,
        to: person?.name ?? null
      },
      {
        id: `e-${id}-3`,
        actor: PEOPLE[1],
        at: new Date(Math.max(created, updated)).toISOString(),
        field: 'state',
        from: 'Active',
        to: state.name
      }
    ];
    const description = `## Summary\n\n${title}.\n\n### Steps\n\n1. Open the app\n2. Do the thing\n3. Watch it fail\n\n### Expected\n\nIt works. See \`config.ts\` for the relevant switch.\n`;
    return { issue, description, comments, events };
  });
}

const rows = () => (store ??= build());

const wait = <T>(value: T, ms = 140) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function inScope(issue: Issue, scope: string) {
  if (scope === 'assigned') return issue.assignee?.id === ME.id;
  if (scope === 'created') return issue.id % 3 === 0;
  if (scope === 'sprint') return issue.iteration === ITERATIONS[1];
  if (scope === 'recent') return Date.now() - Date.parse(issue.updatedAt) < 7 * DAY;
  return true;
}

export function fixtureList(filter: IssueFilter) {
  const query = filter.query?.trim().toLowerCase() ?? '';
  const list = rows()
    .map((row) => row.issue)
    .filter(
      (issue) =>
        inScope(issue, filter.scope) &&
        (filter.includeClosed || !['done', 'canceled'].includes(issue.category)) &&
        (!filter.project || issue.project === filter.project) &&
        (!query || issue.title.toLowerCase().includes(query))
    );
  return wait(clone(list));
}

function detailOf(row: Fixture): IssueDetail {
  const all = rows();
  return {
    issue: row.issue,
    description: row.description,
    comments: row.comments,
    events: row.events,
    requests:
      row.issue.id % 4 === 0
        ? [
            {
              instanceId: 0,
              projectId: 0,
              iid: 311,
              title: `Fix: ${row.issue.title}`,
              webUrl: 'https://dev.azure.com/example/Platform/_git/api/pullrequest/311'
            }
          ]
        : [],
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
    states: STATES
  };
}

const find = (id: number) => {
  const row = rows().find((item) => item.issue.id === id);
  if (!row) throw { code: 'notFound', message: `issue ${id}` };
  return row;
};

export const fixtureGet = (id: number) => wait(clone(detailOf(find(id))));

export function fixtureUpdate(id: number, patch: IssuePatch) {
  const row = find(id);
  const issue = row.issue;
  if (patch.title !== null) issue.title = patch.title;
  if (patch.description !== null) row.description = patch.description;
  if (patch.state !== null) {
    const state = STATES.find((item) => item.name === patch.state);
    if (state) {
      issue.state = state.name;
      issue.category = state.category;
    }
  }
  if (patch.assigneeId !== null) {
    issue.assignee = PEOPLE.find((person) => person.id === patch.assigneeId) ?? null;
  }
  if (patch.priority !== null) issue.priority = patch.priority;
  if (patch.labels !== null) {
    issue.labels = patch.labels
      .map((name) => LABELS.find((label) => label.name === name))
      .filter((label): label is IssueLabel => label !== undefined);
  }
  if (patch.iteration !== null) issue.iteration = patch.iteration === '' ? null : patch.iteration;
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
  return wait(clone(comment));
}

export function fixtureCreate(issue: NewIssue) {
  const id = nextId++;
  const created: Issue = {
    instanceId: FIXTURE_INSTANCE_ID,
    project: issue.project,
    id,
    key: `#${id}`,
    title: issue.title,
    state: 'New',
    category: 'backlog' as StatusCategory,
    priority: issue.priority ?? 0,
    kind: issue.kind,
    assignee: PEOPLE.find((person) => person.id === issue.assigneeId) ?? null,
    labels: issue.labels
      .map((name) => LABELS.find((label) => label.name === name))
      .filter((label): label is IssueLabel => label !== undefined),
    iteration: null,
    parentId: null,
    estimate: null,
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
    states: STATES,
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

export function fixtureLinkRequest(projectId: number, iid: number, issueId: number) {
  const linked = linkedIds(projectId, iid);
  if (!linked.includes(issueId)) requestLinks.set(requestKey(projectId, iid), [...linked, issueId]);
  return wait(null);
}

export function fixtureUnlinkRequest(projectId: number, iid: number, issueId: number) {
  const linked = linkedIds(projectId, iid);
  requestLinks.set(
    requestKey(projectId, iid),
    linked.filter((id) => id !== issueId)
  );
  return wait(null);
}
