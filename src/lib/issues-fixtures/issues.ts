import type {
  Field,
  Issue,
  IssueComment,
  IssueDetail,
  IssueFilter,
  IssueLabel,
  IssueOptions,
  IssuePage,
  IssuePatch,
  KindChangeResult,
  LinkedRequest,
  NewIssue,
  SavedQuery
} from '@/lib/bindings.gen';
import {
  FIXTURE_INSTANCE_ID,
  type Fixture,
  ITERATIONS,
  KINDS,
  LABELS,
  ME,
  PEOPLE,
  PROJECTS,
  STATES_BY_KIND,
  fieldsFor,
  find,
  inScope,
  rows,
  statesOf,
  textsFor
} from '@/lib/issues-fixtures/data';
import { requestsOf } from '@/lib/issues-fixtures/requests';
import { clone, offline, partial, wait } from '@/lib/issues-fixtures/util';

let nextId = 2000;

/** The sample list pages at this size, so "Load more" can be tried with a short list. */
const SAMPLE_PAGE = 24;

/** When the sample list was last "read from the host". The first answer is a few minutes old. */
let savedAt = Date.now() - 4 * 60_000;

const SAVED_QUERIES: Array<SavedQuery & { kind: string }> = [
  { id: 'q-1', name: 'All bugs', kind: 'Bug', folder: 'Shared Queries' },
  { id: 'q-2', name: 'Stories for refinement', kind: 'User Story', folder: 'Shared Queries/Team' },
  { id: 'q-3', name: 'Tasks I watch', kind: 'Task', folder: 'My Queries' }
].map((query) => ({ ...query, project: PROJECTS[0] }));

export const fixtureSavedQueries = (): Promise<SavedQuery[]> => wait(clone(SAVED_QUERIES), 200);

function matches(issue: Issue, filter: IssueFilter) {
  const query = filter.query?.trim().toLowerCase() ?? '';
  const saved = SAVED_QUERIES.find((item) => item.id === filter.savedQuery?.id);
  return (
    (saved ? issue.kind === saved.kind : inScope(issue, filter.scope)) &&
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

export const fail = (ms: number) =>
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

function detailOf(row: Fixture): IssueDetail {
  const all = rows();
  return {
    issue: {
      ...row.issue,
      childCount: all.filter((other) => other.issue.parentId === row.issue.id).length,
      requestState: summarize(requestsOf(row).map((item) => item.state))
    },
    description: row.description,
    texts: row.texts,
    fields: row.fields,
    related: row.links.flatMap((link) => {
      const other = all.find((item) => item.issue.id === link.id);
      return other ? [{ kind: link.kind, issue: other.issue }] : [];
    }),
    attachments:
      row.issue.id % 4 === 0
        ? [
            {
              name: 'redirect-trace.har',
              webUrl: 'https://dev.azure.com/example/_apis/wit/attachments/1',
              size: 184_320
            }
          ]
        : [],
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
  for (const text of row.texts) {
    text.body = patch.texts?.find((item) => item.field === text.field)?.body ?? text.body;
  }
  for (const field of row.fields) {
    const change = patch.fields?.find((item) => item.field === field.field);
    if (change) field.value = change.value;
  }
  const { link, unlink } = patch;
  if (link) row.links.push(link);
  if (unlink) {
    row.links = row.links.filter((item) => item.kind !== unlink.kind || item.id !== unlink.id);
  }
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
  const bug = issue.kind === 'Bug';
  rows().unshift({
    issue: created,
    description: bug ? '' : issue.description,
    texts: textsFor(issue.kind, bug ? issue.description : ''),
    fields: fieldsFor(issue.kind),
    links: [],
    comments: [],
    events: []
  });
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

const summarize = (states: LinkedRequest['state'][]): Issue['requestState'] => {
  if (states.length === 0) return 'none';
  if (states.includes('open')) return 'open';
  return states.includes('merged') ? 'merged' : 'closed';
};

/** Sample kind change. A Bug cannot become anything else, so the failure path can be seen. */
export function fixtureChangeKinds(ids: number[], kind: string): Promise<KindChangeResult> {
  const result: KindChangeResult = { changed: [], failed: [] };
  for (const id of ids) {
    const row = find(id);
    if (row.issue.kind === 'Bug') {
      result.failed.push({
        id,
        message: 'The rules of the project do not allow a Bug to change type.'
      });
      continue;
    }
    row.issue.kind = kind;
    if (!statesOf(kind).some((state) => state.name === row.issue.state)) {
      const first = statesOf(kind)[0];
      row.issue.state = first.name;
      row.issue.category = first.category;
    }
    row.issue.updatedAt = new Date().toISOString();
    result.changed.push(clone(detailOf(row)));
  }
  return wait(result, 300);
}
