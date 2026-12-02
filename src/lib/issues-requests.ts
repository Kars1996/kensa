import type { Issue, LinkedRequest, RequestState } from './bindings.gen';

/** What Kensa knows about one pull request that an issue links to. */
export type KnownRequest = Pick<
  LinkedRequest,
  'instanceId' | 'projectId' | 'iid' | 'title' | 'webUrl' | 'state' | 'repo' | 'author' | 'draft'
>;

/** A pull request number is unique over a host, so the host and the number tell it apart. */
export const requestKey = (instanceId: number, iid: number) => `${instanceId}:${iid}`;

const RANK: Record<RequestState, number> = { open: 3, merged: 2, closed: 1, unknown: 0, none: 0 };

/**
 * The one state that stands for several requests: any open one makes it open. Otherwise a request
 * that is not known makes it unknown, then merged, and only closed ones make it closed.
 */
export function summarizeStates(states: RequestState[], unresolved: number): RequestState {
  if (states.includes('open')) return 'open';
  if (unresolved > 0) return 'unknown';
  if (states.length === 0) return 'none';
  return states.reduce((best, state) => (RANK[state] > RANK[best] ? state : best));
}

/**
 * The issues with the state of their pull requests refined from what is known: the inbox, saved
 * issue pages and the requests the user loaded. The number of requests never changes.
 */
export function withKnownRequests(issues: Issue[], known: Map<string, KnownRequest>): Issue[] {
  return issues.map((issue) => {
    if (issue.requestIds.length === 0) return issue;
    const found = issue.requestIds.flatMap((iid) => {
      const request = known.get(requestKey(issue.instanceId, iid));
      return request ? [request.state] : [];
    });
    const state = summarizeStates(found, issue.requestIds.length - found.length);
    return state === issue.requestState ? issue : { ...issue, requestState: state };
  });
}

/** How many rows have a request whose state is still unknown. */
export const unresolvedCount = (issues: Issue[]) =>
  issues.filter((issue) => issue.requestState === 'unknown').length;

/** The numbers of the requests of these rows whose state is not known yet. */
export function unresolvedIds(issues: Issue[], known: Map<string, KnownRequest>): number[] {
  const ids = new Set<number>();
  for (const issue of issues) {
    for (const iid of issue.requestIds) {
      if (!known.has(requestKey(issue.instanceId, iid))) ids.add(iid);
    }
  }
  return [...ids];
}

/** The values of the pull request filter. */
export const REQUEST_FILTERS = ['has', 'none', 'open', 'merged'] as const;

/** Whether an issue fits one pull request filter value. */
export function fitsRequestFilter(issue: Issue, value: string): boolean {
  switch (value) {
    case 'has':
      return issue.linkedRequests > 0;
    case 'none':
      return issue.linkedRequests === 0;
    case 'open':
      return issue.requestState === 'open';
    case 'merged':
      return issue.requestState === 'merged';
    default:
      return false;
  }
}

/** The sub-issues a delete leaves without a parent: the count the host gave, or the loaded rows. */
export function childrenOfIssue(issue: Issue, loaded: Issue[]): number {
  const counted = loaded.filter(
    (other) => other.instanceId === issue.instanceId && other.parentId === issue.id
  ).length;
  return Math.max(issue.childCount ?? 0, counted);
}
