import type {
  Issue,
  IssueLabel,
  IssuePerson,
  IssueState,
  StatusCategory
} from '@/lib/bindings.gen';

import type { IssuesView } from '@/constants/settings';

/** The order Linear shows the groups in: what is being worked on first, what is finished last. */
export const CATEGORY_ORDER: StatusCategory[] = ['started', 'todo', 'backlog', 'done', 'canceled'];

export const CLOSED_CATEGORIES: StatusCategory[] = ['done', 'canceled'];

export const PRIORITIES = [1, 2, 3, 4, 0] as const;

/** An issue is told apart by its host and its number, as ids repeat between hosts. */
export const issueKey = (issue: Pick<Issue, 'instanceId' | 'id'>) =>
  `${issue.instanceId}:${issue.id}`;

export type IssueGroup = { category: StatusCategory; issues: Issue[] };

/** Newest change first inside a group, as the hosts return them. Empty groups are left out. */
export function groupIssues(issues: Issue[]): IssueGroup[] {
  return CATEGORY_ORDER.map((category) => ({
    category,
    issues: issues
      .filter((issue) => issue.category === category)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  })).filter((group) => group.issues.length > 0);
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
  if (view.status.length > 0 && !view.status.includes(issue.state)) return false;
  if (view.priority.length > 0 && !view.priority.includes(issue.priority)) return false;
  if (view.projects.length > 0 && !view.projects.includes(issue.project)) return false;
  if (view.assignee.length > 0) {
    const who = issue.assignee?.id ?? UNASSIGNED;
    if (!view.assignee.includes(who)) return false;
  }
  if (view.labels.length > 0 && !issue.labels.some((label) => view.labels.includes(label.name))) {
    return false;
  }
  return true;
}

export const viewIsFiltered = (view: IssuesView) =>
  view.status.length +
    view.priority.length +
    view.assignee.length +
    view.labels.length +
    view.projects.length >
  0;

/** What a change to an issue looks like on the row, so a picker can show it before the host answers. */
export type IssueChange = Partial<
  Pick<Issue, 'title' | 'state' | 'category' | 'priority' | 'assignee' | 'labels' | 'iteration'>
>;

export function applyChange(issue: Issue, change: IssueChange): Issue {
  return { ...issue, ...change };
}

export function stateChange(state: IssueState): IssueChange {
  return { state: state.name, category: state.category };
}

export function assigneeChange(person: IssuePerson | null): IssueChange {
  return { assignee: person };
}

export function labelsChange(labels: IssueLabel[]): IssueChange {
  return { labels };
}

/** Every distinct value of a field, sorted, for the filter lists. */
export function distinct(values: string[]) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

/** ISO text from the host to Unix seconds for the age helper. */
export function ageSeconds(iso: string) {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : time / 1000;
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
