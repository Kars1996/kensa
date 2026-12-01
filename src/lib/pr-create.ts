import type { CommitInfo, PrTemplate } from '@/lib/bindings.gen';

import type { SETTING_DEFAULTS } from '@/constants/settings';

/** Words a branch name starts with that say what kind of change it is, not what it is about. */
const BRANCH_KINDS =
  /^(feat|feature|fix|bugfix|hotfix|chore|docs|refactor|test|tests|perf|ci|build|task|story|bug|user|users|wip)$/i;

/** The work item number in a branch name such as `feat/1242-rate-limit` or `AB#1242_rate`. */
export function workItemFromBranch(branch: string): number | null {
  const found = /(?:^|[/_-])(?:AB#)?(\d{2,7})(?=$|[/_-])/i.exec(branch);
  return found ? Number(found[1]) : null;
}

/** A readable title from a branch name: `feat/1242-rate-limit-api` gives `Rate limit api`. */
export function titleFromBranch(branch: string): string {
  const parts = branch.split('/').filter(Boolean);
  const kept = parts.length > 1 && BRANCH_KINDS.test(parts[0]) ? parts.slice(1) : parts;
  const words = kept
    .join(' ')
    .replace(/^(?:AB#)?\d{2,7}(?=[\s_-])[\s_-]*/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!words) return '';
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export type TitleSource = (typeof SETTING_DEFAULTS)['prTitleFrom'];

type TitleInput = {
  from: TitleSource;
  branch: string;
  /** The commits of the request, oldest first. */
  commits: CommitInfo[];
  /** The title of the work item the branch names, when it has been read. */
  workItem?: { key: string; title: string } | null;
};

/**
 * The title a new request starts with. One commit gives its subject. Several give the subject of
 * the first, which is what the work began as. A work item and a branch name are used when asked
 * for, and each falls back to the commits when it has nothing.
 */
export function deriveTitle({ from, branch, commits, workItem }: TitleInput): string {
  const fromCommits = commits.length > 0 ? commits[0].summary.trim() : '';
  if (from === 'workItem' && workItem) return `${workItem.title.trim()} (${workItem.key})`;
  if (from === 'branch') return titleFromBranch(branch) || fromCommits;
  return fromCommits || titleFromBranch(branch);
}

/** The description a request starts with when no template is used: the bodies of the commits. */
export function deriveDescription(commits: CommitInfo[]): string {
  if (commits.length === 0) return '';
  if (commits.length === 1) return commits[0].body.trim();
  return commits.map((commit) => `- ${commit.summary.trim()}`).join('\n');
}

const CLOSING_LINE = /^(?:Closes|Fixes) #\d+(?:, #\d+)*\s*$/;

/** The line that closes issues when the request merges, on GitHub and GitLab. */
export function closingLine(numbers: number[]): string {
  return numbers.length === 0 ? '' : `Closes ${numbers.map((n) => `#${n}`).join(', ')}`;
}

/** Add, replace or remove the closing line at the end of a description. */
export function withClosingLine(description: string, numbers: number[]): string {
  const lines = description.replace(/\s+$/, '').split('\n');
  if (lines.length > 0 && CLOSING_LINE.test(lines[lines.length - 1])) lines.pop();
  const body = lines.join('\n').replace(/\s+$/, '');
  const line = closingLine(numbers);
  if (!line) return body;
  return body ? `${body}\n\n${line}` : line;
}

/** The issue numbers in the closing line of a description. */
export function closingNumbers(description: string): number[] {
  const last = description.replace(/\s+$/, '').split('\n').pop() ?? '';
  if (!CLOSING_LINE.test(last)) return [];
  return [...last.matchAll(/#(\d+)/g)].map((match) => Number(match[1]));
}

/** The template to start from: the default one, else the only one. `null` when there is no clear choice. */
export function startTemplate(templates: PrTemplate[]): PrTemplate | null {
  return (
    templates.find((template) => template.isDefault) ??
    (templates.length === 1 ? templates[0] : null)
  );
}

/**
 * The target branch to start with. `last` is the branch the user chose for this project the time
 * before, and it is used only when the host still has it.
 */
export function startTarget(
  strategy: 'default' | 'last',
  defaultBranch: string,
  last: string | undefined,
  branches: string[],
  source: string
): string {
  const usable = (name: string | undefined): name is string =>
    Boolean(name) &&
    name !== source &&
    (branches.length === 0 || branches.includes(name as string));
  if (strategy === 'last' && usable(last)) return last;
  if (defaultBranch !== source) return defaultBranch;
  return branches.find((name) => name !== source) ?? defaultBranch;
}

/** Whether a host's refusal says a request for this branch already exists. */
export function isExistingRequestError(message: string): boolean {
  return /already exists|another open merge request/i.test(message);
}

/** A small, fast hash. It only needs to tell two texts apart. */
export function hashText(text: string): string {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = (hash * 33) ^ text.charCodeAt(index);
  return (hash >>> 0).toString(36);
}

/** The key of a cached AI draft: the same branch head, template and options are written once. */
export function draftKey(parts: {
  headSha: string;
  template: string;
  style: string;
  language: string;
  testPlan: boolean;
  noFileList: boolean;
  tweak: string;
}): string {
  return `pr:${parts.headSha.slice(0, 12)}:${hashText(
    [
      parts.template,
      parts.style,
      parts.language,
      parts.testPlan,
      parts.noFileList,
      parts.tweak
    ].join('|')
  )}`;
}

/** The key under which defaults for a host or one project are saved. */
export function reviewerKey(instanceId: number, project?: string): string {
  return project ? `${instanceId}:${project}` : String(instanceId);
}

/** The default reviewers for a project: its own list when it has one, else the host's. */
export function defaultReviewers<T>(
  saved: Record<string, T[]>,
  instanceId: number,
  project: string
): T[] {
  return saved[reviewerKey(instanceId, project)] ?? saved[reviewerKey(instanceId)] ?? [];
}

/** The JSON object in a model's answer, which may have words or a code fence around it. */
function jsonIn(text: string): { title?: unknown; description?: unknown } | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as { title?: unknown; description?: unknown };
  } catch {
    return null;
  }
}

export type PrDraft = { title: string; description: string };

/** The title and description in a model's answer. A plain answer becomes its first line and the rest. */
export function parsePrDraft(text: string): PrDraft | null {
  const json = jsonIn(text);
  if (json && typeof json.title === 'string') {
    return {
      title: json.title.trim().replace(/\s+/g, ' '),
      description: typeof json.description === 'string' ? json.description.trim() : ''
    };
  }
  const lines = text.trim().split('\n');
  const title = lines[0]?.replace(/^#+\s*|^title:\s*/i, '').trim();
  if (!title) return null;
  return { title, description: lines.slice(1).join('\n').trim() };
}
