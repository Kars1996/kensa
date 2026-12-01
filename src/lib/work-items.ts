import { mentionedWorkItems } from '@/lib/issues-model';

/**
 * Work items named by a branch: `feature/1234-new-login`, `users/ana/bug-512`, `1234_fix`. Only
 * numbers of three digits or more count, so `v2` or `step-1` are left alone, and a date in the
 * name is not mistaken for an id. The ones nearest the start are first.
 */
export function branchWorkItemIds(branch: string | undefined | null): number[] {
  if (!branch) return [];
  const withoutDates = branch.replace(/\b(19|20)\d{2}[-_./]?\d{2}[-_./]?\d{2}\b/g, ' ');
  const found: number[] = [];
  for (const match of withoutDates.matchAll(/(?<![A-Za-z0-9.])(\d{3,7})(?![A-Za-z0-9.])/g)) {
    const id = Number(match[1]);
    if (!found.includes(id)) found.push(id);
  }
  return found;
}

/** The line that links a commit to work items in Azure DevOps, which reads `#id` in a message. */
export function workItemsLine(ids: number[]): string {
  return ids.length === 0 ? '' : `Related work items: ${ids.map((id) => `#${id}`).join(', ')}`;
}

/**
 * The description with the work items line added, or replaced when an earlier line is there. The
 * line goes last, after a blank line, where trailers go.
 */
export function withWorkItemsLine(description: string, ids: number[]): string {
  const stripped = description.replace(/\n*^Related work items: .*$/gm, '').trimEnd();
  const line = workItemsLine(ids);
  if (!line) return stripped;
  return stripped === '' ? line : `${stripped}\n\n${line}`;
}

// The work items chosen for a branch stay chosen for its next commits, since a branch is usually
// one piece of work. They are kept for the run, not saved.
const chosen = new Map<string, number[]>();

export const chosenWorkItems = (repoId: number, branch: string | undefined) =>
  chosen.get(`${repoId}:${branch ?? ''}`) ?? [];

export function rememberWorkItems(repoId: number, branch: string | undefined, ids: number[]) {
  chosen.set(`${repoId}:${branch ?? ''}`, ids);
}

/**
 * The message with `id` added to its `Related work items:` line, which Azure reads when the commit
 * is pushed. The message is left as it is when it already names the work item anywhere.
 */
export function addWorkItemToMessage(message: string, id: number): string {
  if (mentionedWorkItems(message).includes(id)) return message;
  const line = /^Related work items: (.*)$/m.exec(message);
  const existing = line ? mentionedWorkItems(line[1]) : [];
  return withWorkItemsLine(message, [...existing, id]);
}

/** The whole message of a commit, from the summary and the body that git keeps apart. */
export const fullMessage = (commit: { summary: string; body: string }) =>
  commit.body ? [commit.summary, commit.body].join('\n\n') : commit.summary;
