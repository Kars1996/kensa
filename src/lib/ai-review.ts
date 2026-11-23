import type { QueryClient } from '@tanstack/react-query';

import { patchFilesOf } from '@/components/diff/patch-stats';
import { askAi, extractJson, loadAi, storeAi } from '@/lib/ai';
import { prepareDiff, skippedNote } from '@/lib/ai-input';
import { commands } from '@/lib/ipc';
import { mergeRequestPatchQuery, mergeRequestQuery } from '@/lib/queries';

import { COPY } from '@/constants';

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

export type SavedReview = { sha: string; findings: Finding[]; looked: string[] };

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

const SYSTEM = `You review a merge request for a careful human reviewer. You only see the diff, so you can be wrong.
Reply with only one JSON object, no other text. It is one of two shapes.

1. If you need to read code outside the diff to judge something, ask for it:
{"need":[{"path":string,"start":number,"end":number}]}
At most ${MAX_LOOKUPS} ranges of at most ${MAX_LOOKUP_LINES} lines each, from the new version of a file in this repository. You may ask in at most ${MAX_ROUNDS - 1} rounds.

2. Otherwise give your findings:
{"findings":[{"file":string,"line":number,"severity":"bug"|"risk"|"nit","title":string,"detail":string,"evidence":string,"suggestion":string|null,"confidence":"high"|"medium"|"low"}]}

Rules:
- Report only what is in the changed lines or directly caused by them. At most ${MAX_FINDINGS} findings. An empty list is a good answer when the change looks fine.
- "line" is the line number in the NEW version of the file. "evidence" is one to three lines copied exactly from that file at that line, nothing paraphrased. A finding with no exact evidence will be thrown away.
- "bug" is a defect you can point at. "risk" is something that may break depending on context. "nit" is style or naming, and report very few of those.
- "detail" is one to three plain sentences: what is wrong, and why it matters. If you are guessing, say so and set confidence to "low". Never claim certainty.
- "suggestion" is replacement code for the evidence lines only when you are sure of it, otherwise null.
- Do not praise, do not comment on files you were not shown, and never invent code you did not see.`;

type Ask = { path: string; start: number; end: number };

type Raw = {
  need?: Ask[];
  findings?: Array<{
    file?: string;
    line?: number;
    severity?: string;
    title?: string;
    detail?: string;
    evidence?: string;
    suggestion?: string | null;
    confidence?: string;
  }>;
};

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

type Options = {
  queryClient: QueryClient;
  instanceId: number;
  projectId: number;
  iid: number;
  headSha: string;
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
}: Options): Promise<SavedReview> {
  const mrKey = `${instanceId}:${projectId}:${iid}`;
  const [detail, patch] = await Promise.all([
    queryClient.fetchQuery(mergeRequestQuery(instanceId, projectId, iid)),
    queryClient.fetchQuery(mergeRequestPatchQuery(instanceId, projectId, iid, headSha))
  ]);
  const prepared = prepareDiff(queryClient, patch);
  if (prepared.tooBig) throw new Error(prepared.tooBig);
  const changed = new Set(patchFilesOf(patch).map((file) => file.name));

  const fileCache = new Map<string, string[] | null>();
  const lines = async (path: string) => {
    if (!fileCache.has(path)) {
      const text = await commands
        .getMergeRequestFile(instanceId, projectId, headSha, path)
        .catch(() => null);
      fileCache.set(path, text === null ? null : text.split(/\r?\n/));
    }
    return fileCache.get(path) ?? null;
  };

  const looked: string[] = [];
  const base = [
    `Title: ${detail.row.title}`,
    `Description:\n${detail.description || '(none)'}`,
    skippedNote(prepared.skipped),
    `Diff:\n${prepared.text}`
  ]
    .filter(Boolean)
    .join('\n\n');
  let context = '';
  let raw: Raw | null = null;

  for (let round = 1; round <= MAX_ROUNDS; round += 1) {
    onStatus?.(round === 1 ? COPY.mr.review.reading : COPY.mr.review.lookingUp);
    const closing =
      round === MAX_ROUNDS
        ? '\n\nYou cannot ask for more code now. Answer with your findings.'
        : '';
    const answer = await askAi(queryClient, SYSTEM, `${base}${context}${closing}`);
    raw = extractJson<Raw>(answer);
    if (!raw) throw new Error(COPY.mr.review.unreadable);
    if (!raw.need || raw.need.length === 0 || round === MAX_ROUNDS) break;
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
    const file = found.file ?? '';
    const evidence = (found.evidence ?? '').trim();
    // A finding on a file outside the change cannot become a comment, and one with no quote cannot be checked.
    if (!changed.has(file) || !evidence || !found.title) continue;
    const body = await lines(file);
    if (!body) continue;
    const wanted = squash(evidence.split('\n')[0] ?? '');
    const claimed = Math.floor(found.line ?? 0);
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
      line = Math.min(Math.max(claimed, 1), Math.max(body.length, 1));
    findings.push({
      id: `${headSha.slice(0, 7)}-${index}`,
      file,
      line,
      severity: found.severity === 'bug' || found.severity === 'nit' ? found.severity : 'risk',
      title: found.title,
      detail: found.detail ?? '',
      evidence,
      suggestion: confidence === 'unverified' ? null : (found.suggestion ?? null),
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
  storeAi(queryClient, reviewKey(mrKey), JSON.stringify(saved));
  return saved;
}
