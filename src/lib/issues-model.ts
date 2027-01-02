import type {
  Issue,
  IssueDetail,
  IssueFilter,
  IssueLabel,
  IssueOptions,
  IssuePerson,
  IssueScope,
  IssueState,
  SavedQueryRef,
  StatusCategory
} from '@/lib/bindings.gen';
import { formatAge } from '@/lib/format';
import { fitsRequestFilter } from '@/lib/issues-requests';

import type { IssuesView } from '@/constants/settings';

import { issueKey } from './keys.ts';

/** The order Linear shows the groups in: what is being worked on first, what is finished last. */
const CATEGORY_ORDER: StatusCategory[] = ['started', 'todo', 'backlog', 'done', 'canceled'];

export const CLOSED_CATEGORIES: StatusCategory[] = ['done', 'canceled'];

export const PRIORITIES = [1, 2, 3, 4, 0] as const;

/** `null` is the description, which every issue has. The others go by the host's own field name. */
export type IssueTextPart = { field: string | null; name: string; body: string };

/** The long texts of an issue in the order its host shows them: a bug starts with repro steps. */
export function textParts(
  { description, texts }: Pick<IssueDetail, 'description' | 'texts'>,
  descriptionName: string
): IssueTextPart[] {
  return [
    ...texts.filter((text) => text.leads),
    { field: null, name: descriptionName, body: description },
    ...texts.filter((text) => !text.leads)
  ];
}

/** The same texts as one piece of Markdown, each under its name when there are several. */
export function joinedText(detail: Pick<IssueDetail, 'description' | 'texts'>, name: string) {
  const parts = textParts(detail, name).filter((part) => part.body.trim());
  if (parts.length === 1) return parts[0].body;
  return parts.map((part) => `## ${part.name}\n\n${part.body.trim()}`).join('\n\n');
}

/** A typed number, with a comma or a point, or `null` when it is none. */
export function numberFrom(text: string): number | null {
  const number = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(number) ? number : null;
}

/** How a click on a row or card changes the selection: one more or fewer, or everything up to it. */
export type SelectMode = 'toggle' | 'range';

/** Shift extends a range from the last pick. Anything else toggles the one issue. */
export const selectModeOf = (event: { shiftKey: boolean }): SelectMode =>
  event.shiftKey ? 'range' : 'toggle';

export type IssueGroup = {
  category: StatusCategory;
  issues: Issue[];
  /** The host's own state name when every issue in the group has the same one, such as "Active". */
  state: string | null;
};

/** The state every issue shares, or `null` when they differ. */
function sharedState(issues: Issue[]): string | null {
  const first = issues[0]?.state;
  return first !== undefined && issues.every((issue) => issue.state === first) ? first : null;
}

/** Newest change first inside a group, as the hosts return them. Empty groups are left out. */
export function groupIssues(issues: Issue[]): IssueGroup[] {
  return CATEGORY_ORDER.map((category) => {
    const inGroup = issues
      .filter((issue) => issue.category === category)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { category, issues: inGroup, state: sharedState(inGroup) };
  }).filter((group) => group.issues.length > 0);
}

/** Whether a person is the signed-in one. Hosts differ in which of the two they match on. */
export function isMe(person: IssuePerson | null, me: IssuePerson | null) {
  if (!person || !me) return false;
  if (me.id !== '' && person.id === me.id) return true;
  return me.username !== '' && person.username.toLowerCase() === me.username.toLowerCase();
}

/** The sub-issues of each issue among the rows that are loaded, as done over all. */
export function childProgress(issues: Issue[]): Map<string, { done: number; total: number }> {
  const byParent = new Map<string, { done: number; total: number }>();
  for (const issue of issues) {
    if (issue.parentId === null) continue;
    const key = issueKey({ instanceId: issue.instanceId, id: issue.parentId });
    const entry = byParent.get(key) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (CLOSED_CATEGORIES.includes(issue.category)) entry.done += 1;
    byParent.set(key, entry);
  }
  return byParent;
}

/**
 * The list a screen starts from: a scope and whether finished issues count, with no narrowing. A
 * saved query takes the place of both.
 */
export const baseFilter = (
  scope: IssueScope,
  includeClosed: boolean,
  savedQuery: SavedQueryRef | null = null
): IssueFilter => ({
  scope,
  savedQuery: savedQuery && { id: savedQuery.id, project: savedQuery.project },
  query: null,
  project: null,
  includeClosed,
  states: [],
  assignees: [],
  labels: [],
  priorities: [],
  limit: 200,
  offset: 0
});

/**
 * The header chips and the search words as a host filter, or `null` when nothing narrows the list.
 * The host filters by sign-in name, so an assignee id is looked up among the people on screen. An
 * assignee that cannot be found is left to the instant filter on the loaded rows.
 */
export function narrowFilter(
  base: IssueFilter,
  view: IssuesView,
  query: string,
  people: IssuePerson[]
): IssueFilter | null {
  // The host only answers "is". A field that reads "is not" is left to the instant filter.
  const keep = (field: string) => !view.exclude.includes(field);
  const assignees = (keep('assignee') ? view.assignee : []).flatMap((id) =>
    id === UNASSIGNED ? [''] : (people.find((person) => person.id === id)?.username ?? [])
  );
  const words = query.trim();
  const narrow: IssueFilter = {
    ...base,
    query: words === '' ? null : words,
    project: keep('projects') && view.projects.length === 1 ? view.projects[0] : null,
    states: keep('status') ? view.status : [],
    assignees,
    labels: keep('labels') ? view.labels : [],
    priorities: keep('priority') ? view.priority : []
  };
  const narrowed =
    narrow.query !== null ||
    narrow.project !== null ||
    narrow.states.length +
      narrow.assignees.length +
      narrow.labels.length +
      narrow.priorities.length >
      0;
  return narrowed ? narrow : null;
}

/** The states of one kind of issue. A kind the host did not list has none to offer. */
export function statesOfKind(options: IssueOptions | undefined, kind: string): IssueState[] {
  return options?.statesByKind.find((entry) => entry.kind === kind)?.states ?? [];
}

/** Rows of a page added to the ones before it, each issue once. Later rows win. */
export function appendRows(before: Issue[], more: Issue[]) {
  const incoming = new Set(more.map(issueKey));
  return [...before.filter((issue) => !incoming.has(issueKey(issue))), ...more];
}

const lower = (text: string) => text.toLowerCase();

/** The words in the search box match the title, the number and the labels. */
export function matchesQuery(issue: Issue, query: string) {
  const words = lower(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = lower(
    `${issue.key} ${issue.id} ${issue.title} ${issue.labels.map((label) => label.name).join(' ')}`
  );
  return words.every((word) => haystack.includes(word));
}

export const UNASSIGNED = '__unassigned__';

/** The chips of the header: each narrows the list, and an empty chip lets everything through. */
export function matchesView(issue: Issue, view: IssuesView) {
  // A field with nothing chosen lets everything through. With "is not" the match turns around.
  const holds = (field: string, chosen: unknown[], has: boolean) =>
    chosen.length === 0 || has !== view.exclude.includes(field);
  if (!holds('status', view.status, view.status.includes(issue.state))) return false;
  if (!holds('priority', view.priority, view.priority.includes(issue.priority))) return false;
  if (!holds('projects', view.projects, view.projects.includes(issue.project))) return false;
  if (!holds('kinds', view.kinds, view.kinds.includes(issue.kind))) return false;
  const sprint = issue.iteration ?? NO_ITERATION;
  if (!holds('iterations', view.iterations, view.iterations.includes(sprint))) return false;
  const who = issue.assignee?.id ?? UNASSIGNED;
  if (!holds('assignee', view.assignee, view.assignee.includes(who))) return false;
  const tagged = issue.labels.some((label) => view.labels.includes(label.name));
  if (!holds('labels', view.labels, tagged)) return false;
  const fitsRequest = view.requests.some((value) => fitsRequestFilter(issue, value));
  if (!holds('requests', view.requests, fitsRequest)) return false;
  const days = UPDATED_DAYS[view.updated];
  if (days !== undefined && Date.now() - Date.parse(issue.updatedAt) > days * 86_400_000) {
    return false;
  }
  return true;
}

export const NO_ITERATION = '__no_iteration__';

/** How many days back each "updated" choice reaches. */
const UPDATED_DAYS: Partial<Record<IssuesView['updated'], number>> = {
  '1d': 1,
  '7d': 7,
  '30d': 30,
  '90d': 90
};

export const viewIsFiltered = (view: IssuesView) =>
  view.status.length +
    view.priority.length +
    view.assignee.length +
    view.labels.length +
    view.projects.length +
    view.kinds.length +
    view.iterations.length +
    view.requests.length >
    0 || view.updated !== 'any';

/** What a change to an issue looks like on the row, so a picker can show it before the host answers. */
export type RowChange = Partial<
  Pick<
    Issue,
    | 'title'
    | 'state'
    | 'category'
    | 'priority'
    | 'assignee'
    | 'labels'
    | 'iteration'
    | 'estimate'
    | 'parentId'
    | 'kind'
  >
>;

export function applyChange(issue: Issue, change: RowChange): Issue {
  return { ...issue, ...change };
}

export function stateChange(state: IssueState): RowChange {
  return { state: state.name, category: state.category };
}

export function assigneeChange(person: IssuePerson | null): RowChange {
  return { assignee: person };
}

export function labelsChange(labels: IssueLabel[]): RowChange {
  return { labels };
}

/** Issues grouped by account and project, as a bulk change has to be asked of each one separately. */
export function groupByProject(issues: Issue[]): Array<{ key: string; issues: Issue[] }> {
  const groups = new Map<string, Issue[]>();
  for (const issue of issues) {
    const key = `${issue.instanceId}:${issue.project}`;
    groups.set(key, [...(groups.get(key) ?? []), issue]);
  }
  return [...groups].map(([key, inGroup]) => ({ key, issues: inGroup }));
}

/** Every distinct value of a field, sorted, for the filter lists. */
export function distinct(values: string[]) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

/** A saved copy older than this is read again from the host in the background. */
export const SAVED_STALE_MS = 60_000;

/**
 * How old a saved copy is, as a short age such as `3 m`, or `null` while it is fresh enough to need
 * no note. The time is read here, not in a component, so a render stays the same for the same data.
 */
export function savedAgeOf(fetchedAt: number | null): string | null {
  if (fetchedAt === null || Date.now() - fetchedAt <= SAVED_STALE_MS) return null;
  return formatAge(fetchedAt / 1000);
}

/** The first state of a category, which is where a new issue in that group starts. */
export function firstStateOf(states: IssueState[], category: StatusCategory) {
  return states.find((state) => state.category === category) ?? null;
}

/** The scheme of a link that opens an issue in Kensa. The text after it is the issue number. */
export const ISSUE_LINK_SCHEME = 'kensa-issue:';

/** Parts of a line that must stay as they are: code, links, pictures, autolinks and addresses. */
const PROTECTED = /(`[^`]*`|!?\[[^\]]*\]\([^)]*\)|<[^>]+>|https?:\/\/\S+)/;

/** `#12` or `AB#12` after a space or a bracket, and not the start of a longer word. */
const MENTION = /(^|[\s([,;:"'])((?:AB)?#(\d{1,9}))(?!\w)/gi;

/**
 * Turn `#123` and `AB#123` in markdown into links that open the issue in Kensa. Code, fenced code,
 * existing links and addresses are left alone, and so are headings such as `# Title`.
 */
export function linkIssueMentions(source: string): string {
  let fenced = false;
  return source
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (fenced) return line;
      return line
        .split(PROTECTED)
        .map((part, index) =>
          index % 2 === 1
            ? part
            : part.replace(
                MENTION,
                (_match, before: string, text: string, number: string) =>
                  `${before}[${text}](${ISSUE_LINK_SCHEME}${Number(number)})`
              )
        )
        .join('');
    })
    .join('\n');
}

/**
 * The work item numbers a text names with `#123` or `AB#123`, in the order they first appear, with
 * the same rules as `linkIssueMentions`. A commit message is read this way, with no host call.
 */
export function mentionedWorkItems(source: string): number[] {
  const found: number[] = [];
  let fenced = false;
  for (const line of source.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    line.split(PROTECTED).forEach((part, index) => {
      if (index % 2 === 1) return;
      for (const match of part.matchAll(MENTION)) {
        const id = Number(match[3]);
        if (id > 0 && !found.includes(id)) found.push(id);
      }
    });
  }
  return found;
}

/**
 * The pull request number in what a user types or pastes: `123`, `!123` or an Azure address that
 * ends in `/pullrequest/123`. Anything else is words to search for. The core checks that an
 * address belongs to the connected organisation.
 */
export function pullRequestNumber(text: string): number | null {
  const match = /^!?(\d{1,9})$/.exec(text.trim()) ?? /\/pullrequest\/(\d{1,9})(?![\d])/i.exec(text);
  const number = match ? Number(match[1]) : 0;
  return number > 0 ? number : null;
}
