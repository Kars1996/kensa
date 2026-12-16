import type { LinkedRequest, MergeRequestRow } from '@/lib/bindings.gen';
import { FIXTURE_INSTANCE_ID, type Fixture, ME, find, rows } from '@/lib/issues-fixtures/data';
import { clone, wait } from '@/lib/issues-fixtures/util';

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

// What the issue pages show as linked pull requests. A link made on screen replaces the made-up ones.
const linkedRequests = new Map<number, LinkedRequest[]>();

export const requestsOf = (row: Fixture): LinkedRequest[] =>
  linkedRequests.get(row.issue.id) ?? row.issue.requestIds.map(sampleRequest);

/** Keep the count and the ids of a row in step with the requests that were linked on screen. */
function syncRequests(issueId: number, list: LinkedRequest[]) {
  const issue = find(issueId).issue;
  issue.requestIds = list.map((item) => item.iid);
  issue.linkedRequests = list.length;
}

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

/** The status of some pull requests, as the host would answer. */
export const fixtureLoadRequests = (ids: number[]) => wait(clone(ids.map(sampleRequest)), 500);
