import type { QueryClient } from '@tanstack/react-query';

import { patchFilesOf } from '@/components/diff/patch-stats';
import { clamp } from '@/lib/utils';
import { mrKeyOf } from '@/lib/keys';
import { askAiJson, loadAi, storeAi } from '@/lib/ai';
import { prepareDiff, skippedNote } from '@/lib/ai-input';
import { JsonAnswerError } from '@/lib/ai-json';
import { REVIEW_SCHEMA, type ReviewAnswer } from '@/lib/ai-schemas';
import { commands } from '@/lib/ipc';
import { mergeRequestPatchQuery, mergeRequestQuery } from '@/lib/queries';

import { AI_TOKENS, COPY } from '@/constants';

export type Severity = 'bug' | 'risk' | 'nit';
/** How far a finding can be trusted. A model never gets to say "certain". */
export type Confidence = 'checked' | 'likely' | 'unverified';

export type Finding = {
  id: string;
  file: string;
  line: number;
  severity: Severity;
  title: string;
  detail: string;
  /** The code the finding is about, copied from the file. It is how the finding is checked. */
  evidence: string;
  /** Replacement for the evidence line(s), when the model has an exact one. */
  suggestion: string | null;
  confidence: Confidence;
};

type SavedReview = { sha: string; findings: Finding[]; looked: string[] };

export const reviewKey = (mrKey: string) => `review:${mrKey}`;

export function loadReview(queryClient: QueryClient, mrKey: string): SavedReview | null {
  const text = loadAi(queryClient, reviewKey(mrKey));
  if (!text) return null;
  try {
    const data = JSON.parse(text) as SavedReview;
    return Array.isArray(data.findings) && typeof data.sha === 'string' ? data : null;
  } catch {
    return null;
  }
}

/** Rounds the model may spend asking to read more code before it has to answer. */
const MAX_ROUNDS = 3;
const MAX_LOOKUPS = 4;
const MAX_LOOKUP_LINES = 160;
const MAX_FINDINGS = 12;

/** What is under review. A branch has no request yet, so there is no one else to catch a mistake. */
type ReviewSubject = 'request' | 'branch';

const INTRO: Record<ReviewSubject, string> = {
  request: 'You review a merge request for a careful human reviewer.',
  branch:
    'You review a local branch before it is pushed or opened as a merge request, for the developer who wrote it. The title is the branch name and the description says what it is compared with. Review it with the same care and the same strict evidence rules as a merge request that other people will read.'
};

const system = (
  subject: ReviewSubject
) => `${INTRO[subject]} You only see the diff, so you can be wrong.
Your answer has two lists, "need" and "findings". Fill only one of them and leave the other empty.

1. If you need to read code outside the diff to judge something, list what to read in "need" as path, start line and end line. At most ${MAX_LOOKUPS} ranges of at most ${MAX_LOOKUP_LINES} lines each, from the new version of a file in this repository. You may ask in at most ${MAX_ROUNDS - 1} rounds.

2. Otherwise list your findings in "findings".

Rules:
- Report only what is in the changed lines or directly caused by them. At most ${MAX_FINDINGS} findings. An empty list is a good answer when the change looks fine.
- "line" is the line number in the NEW version of the file. "evidence" is one to three lines copied exactly from that file at that line, nothing paraphrased. A finding with no exact evidence will be thrown away.
- "bug" is a defect you can point at. "risk" is something that may break depending on context. "nit" is style or naming, and report very few of those.
- "detail" is one to three plain sentences: what is wrong, and why it matters. If you are guessing, say so and set confidence to "low". Never claim certainty.
- "suggestion" is replacement code for the evidence lines only when you are sure of it, otherwise null.
- Do not praise, do not comment on files you were not shown, and never invent code you did not see.`;

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

type MergeRequestOptions = {
  queryClient: QueryClient;
  instanceId: number;
  projectId: number;
  iid: number;
  headSha: string;
  onStatus?: (status: string) => void;
};

type PatchOptions = {
  queryClient: QueryClient;
  /** Where the saved review goes, with `reviewKey`. */
  cacheKey: string;
  /** The commit the patch ends at. A review is only current for this commit. */
  sha: string;
  title: string;
  description: string;
  patch: string;
  /** The new version of a file, or `null` when it cannot be read. */
  readFile: (path: string) => Promise<string | null>;
  /** What the patch belongs to. The default is a merge request. */
  subject?: ReviewSubject;
  onStatus?: (status: string) => void;
};

/**
 * Review the diff with the user's model. The model may ask to read a few ranges of other files, in
 * a few bounded rounds, so it does not have to guess at code it cannot see. Every finding is then
 * checked against the real file: the evidence must be there. A finding that cannot be found is kept
 * but marked unverified, and one whose line moved is corrected. Nothing is posted by this function.
 */
export async function reviewMergeRequest({
  queryClient,
  instanceId,
  projectId,
  iid,
  headSha,
  onStatus
}: MergeRequestOptions): Promise<SavedReview> {
  const [detail, patch] = await Promise.all([
    queryClient.fetchQuery(mergeRequestQuery(instanceId, projectId, iid)),
    queryClient.fetchQuery(mergeRequestPatchQuery(instanceId, projectId, iid, headSha))
  ]);
  return reviewPatch({
    queryClient,
    cacheKey: reviewKey(mrKeyOf({ instanceId, projectId, iid })),
    sha: headSha,
    title: detail.row.title,
    description: detail.description,
    patch,
    readFile: (path) =>
      commands.getMergeRequestFile(instanceId, projectId, headSha, path).catch(() => null),
    onStatus
  });
}

/** The same review for any patch: a merge request, or a branch that is not pushed yet. */
export async function reviewPatch({
  queryClient,
  cacheKey,
  sha: headSha,
  title,
  description,
  patch,
  readFile,
  subject = 'request',
  onStatus
}: PatchOptions): Promise<SavedReview> {
  const prepared = prepareDiff(queryClient, patch);
  if (prepared.tooBig) throw new Error(prepared.tooBig);
  const changed = new Set(patchFilesOf(patch).map((file) => file.name));

  const fileCache = new Map<string, string[] | null>();
  const lines = async (path: string) => {
    if (!fileCache.has(path)) {
      const text = await readFile(path);
      fileCache.set(path, text === null ? null : text.split(/\r?\n/));
    }
    return fileCache.get(path) ?? null;
  };

  const looked: string[] = [];
  const base = [
    `Title: ${title}`,
    `Description:\n${description || '(none)'}`,
    skippedNote(prepared.skipped),
    `Diff:\n${prepared.text}`
  ]
    .filter(Boolean)
    .join('\n\n');
  let context = '';
  let raw: ReviewAnswer | null = null;

  for (let round = 1; round <= MAX_ROUNDS; round += 1) {
    onStatus?.(round === 1 ? COPY.mr.review.reading : COPY.mr.review.lookingUp);
    const closing =
      round === MAX_ROUNDS
        ? '\n\nYou cannot ask for more code now. Answer with your findings.'
        : '';
    raw = await askAiJson<ReviewAnswer>(queryClient, {
      name: 'review_round',
      schema: REVIEW_SCHEMA,
      system: system(subject),
      prompt: `${base}${context}${closing}`,
      maxTokens: AI_TOKENS.review,
      check: (answer) =>
        answer.need.length > 0 && answer.findings.length > 0
          ? 'fill only one of need and findings'
          : null
    }).catch((error: unknown) => {
      throw error instanceof JsonAnswerError ? new Error(COPY.mr.review.unreadable) : error;
    });
    if (raw.need.length === 0 || round === MAX_ROUNDS) break;
    let added = '';
    for (const ask of raw.need.slice(0, MAX_LOOKUPS)) {
      const body = await lines(ask.path);
      if (!body) {
        added += `\n\n${ask.path}: not found in this repository.`;
        continue;
      }
      const start = Math.max(1, Math.floor(ask.start) || 1);
      const end = Math.min(body.length, start + MAX_LOOKUP_LINES - 1, Math.floor(ask.end) || start);
      looked.push(`${ask.path}:${start}-${end}`);
      added += `\n\n${ask.path} lines ${start}-${end}:\n${body
        .slice(start - 1, end)
        .map((text, index) => `${start + index}  ${text}`)
        .join('\n')}`;
    }
    context += `\n\nCode you asked to read:${added}`;
  }

  onStatus?.(COPY.mr.review.checking);
  const findings: Finding[] = [];
  for (const [index, found] of (raw?.findings ?? []).slice(0, MAX_FINDINGS).entries()) {
    const file = found.file;
    const evidence = found.evidence.trim();
    // A finding on a file outside the change cannot become a comment, and one with no quote cannot be checked.
    if (!changed.has(file) || !evidence || !found.title) continue;
    const body = await lines(file);
    if (!body) continue;
    const wanted = squash(evidence.split('\n')[0] ?? '');
    const claimed = Math.floor(found.line);
    const at = (line: number) => squash(body[line - 1] ?? '').includes(wanted);
    let line = claimed;
    let confidence: Confidence = 'unverified';
    if (wanted && claimed >= 1 && claimed <= body.length && at(claimed)) {
      confidence = found.confidence === 'high' ? 'checked' : 'likely';
    } else if (wanted) {
      // The model's line number is often a little off, so look for the quoted code nearby.
      const near = Array.from(
        { length: 41 },
        (_, step) => claimed + (step % 2 ? 1 : -1) * Math.ceil(step / 2)
      )
        .filter((candidate) => candidate >= 1 && candidate <= body.length)
        .find(at);
      const anywhere = near ?? body.findIndex((_, i) => at(i + 1)) + 1;
      if (anywhere > 0) {
        line = anywhere;
        confidence = 'likely';
      }
    }
    if (confidence === 'unverified')
      line = clamp(claimed, 1, Math.max(body.length, 1));
    findings.push({
      id: `${headSha.slice(0, 7)}-${index}`,
      file,
      line,
      severity: found.severity === 'bug' || found.severity === 'nit' ? found.severity : 'risk',
      title: found.title,
      detail: found.detail,
      evidence,
      suggestion: confidence === 'unverified' ? null : found.suggestion,
      confidence
    });
  }
  // The checked and likely findings come first, and bugs before the rest.
  const rank = { bug: 0, risk: 1, nit: 2 } as const;
  const trust = { checked: 0, likely: 1, unverified: 2 } as const;
  findings.sort(
    (a, b) => trust[a.confidence] - trust[b.confidence] || rank[a.severity] - rank[b.severity]
  );
  const saved = { sha: headSha, findings, looked };
  storeAi(queryClient, cacheKey, JSON.stringify(saved));
  return saved;
}
