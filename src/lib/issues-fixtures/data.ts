import type {
  Issue,
  IssueComment,
  IssueEvent,
  IssueField,
  IssueFilter,
  IssueLabel,
  IssueLink,
  IssuePerson,
  IssueState,
  IssueText,
  KindStates
} from '@/lib/bindings.gen';

/** Made-up issues for development builds, so the screens can be built before a host answers. */
export const FIXTURE_INSTANCE_ID = 9001;

export const ME: IssuePerson = {
  id: 'p-me',
  name: 'Sam Rivera',
  username: 'sam.rivera@example.com',
  avatarUrl: null
};

export const PEOPLE: IssuePerson[] = [
  ME,
  { id: 'p-ana', name: 'Ana Okafor', username: 'ana.okafor@example.com', avatarUrl: null },
  { id: 'p-li', name: 'Li Wei', username: 'li.wei@example.com', avatarUrl: null },
  { id: 'p-tom', name: 'Tomás Herrera', username: 'tomas.herrera@example.com', avatarUrl: null },
  { id: 'p-mia', name: 'Mia Johansson', username: 'mia.johansson@example.com', avatarUrl: null },
  { id: 'p-dev', name: 'Dev Patel', username: 'dev.patel@example.com', avatarUrl: null },
  { id: 'p-iris', name: 'Iris Novak', username: 'iris.novak@example.com', avatarUrl: null }
];

export const LABELS: IssueLabel[] = [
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

export const PROJECTS = ['Platform', 'Mobile'];

export const KINDS = ['Bug', 'Task', 'User Story', 'Feature', 'Epic'];

const names = (...wanted: string[]) =>
  wanted.map((name) => STATES.find((state) => state.name === name)!);

/** Each kind has its own states, as on the host: a bug is never "Approved", a task never "In Review". */
export const STATES_BY_KIND: KindStates[] = [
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

export const statesOf = (kind: string) =>
  STATES_BY_KIND.find((entry) => entry.kind === kind)?.states ?? STATES;

export const ITERATIONS = ['Sprint 41', 'Sprint 42', 'Sprint 43'];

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

export const DAY = 86_400_000;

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

export type Fixture = {
  issue: Issue;
  description: string;
  texts: IssueText[];
  fields: IssueField[];
  links: IssueLink[];
  comments: IssueComment[];
  events: IssueEvent[];
};

/** The long texts each kind has in the Agile process. */
export function textsFor(kind: string, reproSteps = ''): IssueText[] {
  const criteria = {
    field: 'Microsoft.VSTS.Common.AcceptanceCriteria',
    name: 'Acceptance Criteria',
    body: '',
    leads: false
  };
  if (kind === 'User Story') return [criteria];
  if (kind !== 'Bug') return [];
  return [
    {
      field: 'Microsoft.VSTS.TCM.ReproSteps',
      name: 'Repro Steps',
      body: reproSteps,
      leads: true
    },
    criteria,
    { field: 'Microsoft.VSTS.TCM.SystemInfo', name: 'System Info', body: '', leads: false }
  ];
}

/** The plain fields each kind has, one of each sort. */
export function fieldsFor(kind: string, remaining: string | null = null): IssueField[] {
  const scheduling = 'Microsoft.VSTS.Scheduling';
  const blocked: IssueField = {
    field: 'Custom.Blocked',
    name: 'Blocked',
    kind: 'flag',
    value: null,
    options: []
  };
  const due: IssueField = {
    field: `${scheduling}.DueDate`,
    name: 'Due Date',
    kind: 'date',
    value: null,
    options: []
  };
  if (kind !== 'Bug' && kind !== 'Task') return [due, blocked];
  return [
    {
      field: `${scheduling}.RemainingWork`,
      name: 'Remaining Work',
      kind: 'number',
      value: remaining,
      options: []
    },
    {
      field: 'Microsoft.VSTS.Common.Severity',
      name: 'Severity',
      kind: 'text',
      value: kind === 'Bug' ? '2 - High' : null,
      options: ['1 - Critical', '2 - High', '3 - Medium', '4 - Low']
    },
    due,
    blocked
  ];
}

let store: Fixture[] | null = null;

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
    const steps = `1. Open the app\n2. Do the thing\n3. Watch it fail\n\n**Expected:** it works. See \`config.ts\` for the relevant switch.\n`;
    const bug = kind === 'Bug';
    return {
      issue,
      description: bug ? '' : `${title}.\n\nSee \`config.ts\` for the relevant switch.\n`,
      texts: textsFor(kind, bug ? steps : ''),
      fields: fieldsFor(kind, '4'),
      links: id === 1200 ? [{ kind: 'predecessor', id: 1242 }] : [],
      comments,
      events
    };
  });
}

export const rows = () => (store ??= build());

const requestIdsFor = (id: number) => [
  ...(id % 4 === 0 ? [311] : []),
  ...(id % 3 === 0 ? [400, 401] : []),
  ...(id % 5 === 0 ? [330] : [])
];

export function inScope(issue: Issue, scope: IssueFilter['scope']) {
  if (scope === 'assigned') return issue.assignee?.id === ME.id;
  if (scope === 'created') return issue.id % 3 === 0;
  if (scope === 'sprint') return issue.iteration === ITERATIONS[1];
  if (scope === 'recent') return Date.now() - Date.parse(issue.updatedAt) < 7 * DAY;
  return true;
}

export const find = (id: number) => {
  const row = rows().find((item) => item.issue.id === id);
  if (!row) throw { code: 'notFound', message: `issue ${id}` };
  return row;
};
