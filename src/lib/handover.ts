import type { QueryClient } from '@tanstack/react-query';

import { askAi } from '@/lib/ai';
import { readCached, writeCached } from '@/lib/ai-cache';
import { trimForAi } from '@/lib/ai-input';
import { loadReview } from '@/lib/ai-review';
import { loadGuide } from '@/lib/guide';
import {
  buildHandover,
  extractHints,
  type HandoverFacts,
  type HandoverSections,
  type HandoverWords
} from '@/lib/handover-model';
import { commands } from '@/lib/ipc';
import { joinedText } from '@/lib/issues-model';
import { issueDetailQuery } from '@/lib/issues-queries/detail';
import { mrKeyOf } from '@/lib/keys';
import {
  discussionsQuery,
  mergeRequestCommitsQuery,
  mergeRequestPipelineQuery,
  mergeRequestQuery,
  prefetchOverview
} from '@/lib/queries';
import { findRepos } from '@/lib/work-flow';

import { COPY, WORK_COPY } from '@/constants';

const copy = WORK_COPY.note;

/** What a handover note is about. */
export type HandoverSubject =
  | { kind: 'request'; instanceId: number; projectId: number; iid: number }
  | { kind: 'issue'; instanceId: number; id: number }
  | { kind: 'branch'; repoId: number; branch: string };

/** Where "Post as a comment" would go. */
type PostTarget =
  | { kind: 'request'; instanceId: number; projectId: number; iid: number; label: string }
  | { kind: 'issue'; instanceId: number; id: number; label: string };

type Collected = {
  facts: HandoverFacts;
  /** Changes whenever the state the note describes changes. It keys the saved AI text. */
  version: string;
  post: PostTarget | null;
};

export const subjectKey = (subject: HandoverSubject) =>
  subject.kind === 'request'
    ? `r:${mrKeyOf(subject)}`
    : subject.kind === 'issue'
      ? `i:${subject.instanceId}:${subject.id}`
      : `b:${subject.repoId}:${subject.branch}`;

export const WORDS: HandoverWords = {
  title: (title, mark) => `${WORK_COPY.handover}: ${title}${mark ? ` (${mark})` : ''}`,
  goal: copy.goal,
  noGoal: copy.noGoal,
  state: copy.state,
  left: copy.left,
  nothingLeft: copy.nothingLeft,
  run: copy.run,
  noRun: copy.noRun,
  risks: copy.risks,
  noRisks: copy.noRisks,
  links: copy.links,
  commits: copy.commits,
  files: copy.files,
  pipeline: copy.pipeline,
  approvals: copy.approvals,
  approvalsOpen: copy.approvalsOpen,
  conflicts: copy.conflicts,
  draft: copy.draft,
  mergeable: copy.mergeable,
  openThreads: copy.openThreads,
  noOpenThreads: copy.noOpenThreads,
  failingChecks: copy.failingChecks,
  unchecked: copy.unchecked,
  uncommitted: copy.uncommitted,
  unpushed: copy.unpushed,
  reviewFindings: copy.reviewFindings,
  bigChange: copy.bigChange,
  aheadBehind: copy.aheadBehind,
  behindRemote: copy.behindRemote,
  branch: copy.branch,
  linkedRequests: copy.linkedRequests,
  children: copy.children,
  stateIssue: copy.state_issue,
  unassigned: copy.unassigned,
  missing: copy.missing,
  generated: copy.generated
};

/** The note as markdown, in the words of the app. */
export const handoverMarkdown = (facts: HandoverFacts, sections: HandoverSections) =>
  buildHandover(facts, sections, WORDS);

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

/** An answer, or `null` with the part named in `missing`. Offline, a part is left out, not fatal. */
async function tryRead<T>(
  missing: string[],
  what: string,
  read: () => Promise<T>
): Promise<T | null> {
  try {
    return await read();
  } catch {
    missing.push(what);
    return null;
  }
}

/** README snippets and package scripts of the clone, when the project has one on this machine. */
async function repoHints(repoId: number) {
  const file = (path: string) =>
    commands.readFileVersion(repoId, 'WORKTREE', path).catch(() => null);
  const [readme, pkg] = await Promise.all([file('README.md'), file('package.json')]);
  const hints = extractHints(readme, pkg);
  return hints.snippets.length + hints.scripts.length > 0 ? hints : undefined;
}

type Mark = (instanceId: number, iid: number) => string;

async function requestFacts(
  queryClient: QueryClient,
  ids: { instanceId: number; projectId: number; iid: number },
  mark: Mark
): Promise<Collected> {
  const { instanceId, projectId, iid } = ids;
  const missing: string[] = [];
  const detail = await queryClient.ensureQueryData(mergeRequestQuery(instanceId, projectId, iid));
  const [commits, pipeline, discussions, issues] = await Promise.all([
    tryRead(missing, 'commits', () =>
      queryClient.ensureQueryData(mergeRequestCommitsQuery(instanceId, projectId, iid))
    ),
    tryRead(missing, 'pipeline', () =>
      queryClient.ensureQueryData(mergeRequestPipelineQuery(instanceId, projectId, iid))
    ),
    tryRead(missing, 'threads', () =>
      queryClient.ensureQueryData(discussionsQuery(instanceId, projectId, iid))
    ),
    tryRead(missing, 'work items', () => commands.listRequestIssues(instanceId, projectId, iid))
  ]);
  const mrKey = mrKeyOf({ instanceId, projectId, iid });
  const guide = loadGuide(queryClient, mrKey);
  const review = loadReview(queryClient, mrKey);
  const repos = await findRepos(queryClient, {
    kind: 'request',
    instanceId,
    projectId,
    iid,
    projectPath: detail.row.projectPath,
    sourceBranch: detail.row.sourceBranch,
    title: detail.row.title
  }).catch(() => null);
  const hints = repos?.repos[0] ? await repoHints(repos.repos[0].id) : undefined;
  const openThreads = (discussions ?? [])
    .filter((thread) => thread.resolvable && !thread.resolved && !thread.notes[0]?.system)
    .map((thread) => {
      const first = thread.notes[0];
      const path = first?.position?.newPath || first?.position?.oldPath || '';
      const line = first?.position?.newLine ?? first?.position?.oldLine ?? null;
      return {
        where: path ? (line ? `\`${path}:${line}\`` : `\`${path}\``) : 'general',
        author: first?.author.name ?? '',
        excerpt: first?.body ?? ''
      };
    });
  const failed = (pipeline?.jobs ?? [])
    .filter((job) => job.status === 'failed')
    .map((job) => job.name);
  const links = [
    { label: copy.request, url: detail.row.webUrl },
    ...(pipeline ? [{ label: copy.pipelineLink, url: pipeline.webUrl }] : []),
    ...(issues ?? []).map((issue) => ({ label: `${copy.issue} ${issue.key}`, url: issue.webUrl }))
  ];
  const facts: HandoverFacts = {
    kind: 'request',
    title: detail.row.title,
    mark: mark(instanceId, iid),
    description: detail.description,
    branch: detail.row.sourceBranch,
    target: detail.row.targetBranch,
    state: detail.state,
    draft: detail.row.draft,
    hasConflicts: detail.row.hasConflicts,
    mergeable: detail.mergeStatus === 'can_be_merged',
    commits: commits?.map((commit) => ({ shortSha: commit.shortSha, title: commit.title })),
    files: {
      count: detail.filesChanged ?? 0,
      added: detail.linesAdded ?? 0,
      removed: detail.linesRemoved ?? 0
    },
    guide: guide?.steps.map((step) => ({ title: step.title, summary: step.summary })),
    pipeline: pipeline ? { status: pipeline.status, failed } : null,
    approvals: detail.approvals
      ? {
          have: detail.approvals.approvedBy.length,
          need: detail.approvals.approvalsRequired
        }
      : null,
    openThreads: discussions ? openThreads : undefined,
    hints,
    reviewFindings: review && review.sha === detail.headSha ? review.findings.length : undefined,
    changedLines: (detail.linesAdded ?? 0) + (detail.linesRemoved ?? 0),
    links,
    missing,
    generatedAt: now()
  };
  return {
    facts,
    version: detail.headSha,
    post: {
      kind: 'request',
      instanceId,
      projectId,
      iid,
      label: `${facts.mark} ${detail.row.title}`
    }
  };
}

async function issueFacts(
  queryClient: QueryClient,
  fixtures: boolean,
  ids: { instanceId: number; id: number },
  mark: Mark
): Promise<Collected> {
  const detail = await queryClient.ensureQueryData(
    issueDetailQuery(fixtures, ids.instanceId, ids.id)
  );
  const requests = detail.requests.map((request) => ({
    mark: mark(request.instanceId, request.iid),
    title: request.title,
    url: request.webUrl
  }));
  const facts: HandoverFacts = {
    kind: 'issue',
    title: detail.issue.title,
    mark: detail.issue.key,
    description: joinedText(detail, COPY.issues.detail.description),
    state: detail.issue.state,
    issue: {
      key: detail.issue.key,
      state: detail.issue.state,
      assignee: detail.issue.assignee?.name ?? null,
      requests,
      children: {
        done: detail.children.filter((child) => child.category === 'done').length,
        total: detail.children.length
      }
    },
    links: [
      { label: copy.issue, url: detail.issue.webUrl },
      ...requests.map((request) => ({ label: `${copy.request} ${request.mark}`, url: request.url }))
    ],
    missing: detail.partial ? ['linked items'] : [],
    generatedAt: now()
  };
  return {
    facts,
    version: detail.issue.updatedAt,
    post: {
      kind: 'issue',
      instanceId: ids.instanceId,
      id: ids.id,
      label: `${detail.issue.key} ${detail.issue.title}`
    }
  };
}

async function branchFacts(
  queryClient: QueryClient,
  repoId: number,
  branch: string,
  mark: Mark
): Promise<Collected> {
  const overview = await queryClient.fetchQuery({ ...prefetchOverview(repoId), staleTime: 0 });
  const linked = await commands.linkedForBranch(repoId, branch).catch(() => []);
  const local = {
    uncommitted: overview.status.staged.length + overview.status.unstaged.length,
    unpushed: overview.unpushed.commits.length,
    ahead: overview.status.ahead,
    behind: overview.status.behind
  };
  const first = linked[0];
  if (first) {
    const base = await requestFacts(queryClient, first, mark);
    return { ...base, facts: { ...base.facts, ...local } };
  }
  const hints = await repoHints(repoId);
  const facts: HandoverFacts = {
    kind: 'branch',
    title: branch,
    mark: branch,
    description: '',
    branch,
    commits: overview.unpushed.commits.map((commit) => ({
      shortSha: commit.shortSha,
      title: commit.summary
    })),
    hints,
    links: [],
    missing: [],
    generatedAt: now(),
    ...local
  };
  return {
    facts,
    version: `${overview.unpushed.commits[0]?.sha ?? branch}:${local.uncommitted}`,
    post: null
  };
}

/** Gather everything the note needs. Each part that cannot be read is named in `missing`. */
export function collectFacts(
  queryClient: QueryClient,
  subject: HandoverSubject,
  fixtures: boolean,
  mark: Mark
): Promise<Collected> {
  if (subject.kind === 'request') return requestFacts(queryClient, subject, mark);
  if (subject.kind === 'issue') return issueFacts(queryClient, fixtures, subject, mark);
  return branchFacts(queryClient, subject.repoId, subject.branch, mark);
}

const SYSTEM = `You write a handover note for a developer who will pick up this work, or for the author in a few weeks.
You get a note built from facts, in markdown. Rewrite it as a tight narrative with the same headings in the same order.
Rules: use only facts in the note. Never invent a file, a command, a person, a result or a reason. Do not say that tests pass unless the note says so. Keep every link, every command and every branch name exactly as given. Keep it short: one to four sentences or bullets per section. Do not praise. If a section says there is nothing, say so in one line. Reply with only the markdown.`;

const MAX_INPUT = 20_000;
const CACHE_LIMIT = 20;

export const narrativeKey = (subject: HandoverSubject, version: string) =>
  `handover:${subjectKey(subject)}:${version}`;

export const savedNarrative = (queryClient: QueryClient, key: string) =>
  readCached(queryClient, 'handoverCache', key);

/** A model's answer without the code fence it sometimes wraps around the whole thing. */
function unwrap(answer: string) {
  const text = answer.trim();
  const fenced = /^```(?:markdown|md)?\n([\s\S]*?)\n```$/.exec(text);
  return (fenced ? fenced[1] : text).trim();
}

/**
 * Turn the note into a narrative with the user's model. The text is cleaned of secrets and home
 * folders first, and a note that is too long is refused. The answer is saved by head commit.
 */
export async function writeNarrative(queryClient: QueryClient, markdown: string, key: string) {
  if (markdown.length > MAX_INPUT) throw new Error(WORK_COPY.handoverDialog.aiTooBig);
  const answer = unwrap(await askAi(queryClient, SYSTEM, trimForAi(markdown, MAX_INPUT)));
  if (!answer) throw new Error(WORK_COPY.handoverDialog.aiFailed);
  writeCached(queryClient, 'handoverCache', key, answer, CACHE_LIMIT);
  return answer;
}
