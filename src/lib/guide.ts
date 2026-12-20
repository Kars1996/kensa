import type { QueryClient } from '@tanstack/react-query';

import { fileStats, patchFilesOf } from '@/components/diff/patch-stats';
import { askAiJson, loadAi, storeAi } from '@/lib/ai';
import { prepareDiff, skippedNote } from '@/lib/ai-input';
import { JsonAnswerError } from '@/lib/ai-json';
import { GUIDE_SCHEMA, type GuideAnswer } from '@/lib/ai-schemas';
import { mrKeyOf } from '@/lib/keys';
import {
  mergeRequestCommitsQuery,
  mergeRequestPatchQuery,
  mergeRequestQuery,
  rangePatchQuery
} from '@/lib/queries';

import { AI_TOKENS, COPY } from '@/constants';

type GuideStep = {
  title: string;
  summary: string;
  caveat?: string | null;
  files: string[];
};

/** A drafted guide and the head commit it was written for. */
export type SavedGuide = { sha: string; steps: GuideStep[] };

/** One guide per merge request. It is kept after a push, so the next draft can be an edit. */
export const guideKey = (mrKey: string) => `guide:${mrKey}`;

export function loadGuide(queryClient: QueryClient, mrKey: string): SavedGuide | null {
  const text = loadAi(queryClient, guideKey(mrKey));
  if (!text) return null;
  try {
    const data = JSON.parse(text) as SavedGuide;
    return Array.isArray(data.steps) && typeof data.sha === 'string' ? data : null;
  } catch {
    return null;
  }
}

const DRAFT_SYSTEM = `You help a code reviewer read a merge request in a sensible order.
Rules: 3 to 6 steps. Order them so each step builds on the one before. Every changed file appears in exactly one step, written exactly as given. A title is short and says what the step does. A summary is one to three plain sentences on what changed and why. A caveat is one sentence on a risk or a behaviour change the reviewer should check, or null. Do not praise, do not tell the reviewer to approve, and do not invent files.`;

const UPDATE_SYSTEM = `You keep a code reviewer's guide to a merge request up to date after a new push.
You get the existing guide, the new commits and only the diff of the push. Answer with the full updated guide.
Rules: change as little as you can. Keep every step, title and summary that the push did not touch, word for word. Put new files in the step they belong to, or add a step for them. Remove files that are no longer changed. Adjust a summary or a caveat only where the push changed what it says. Every changed file appears in exactly one step, written exactly as given. Do not praise and do not invent files.`;

type Options = {
  queryClient: QueryClient;
  instanceId: number;
  projectId: number;
  iid: number;
  /** The head commit to write the guide for. */
  headSha: string;
  /** Edit the saved guide when there is one from an earlier push. Without it the guide is written again. */
  reuse: boolean;
};

/**
 * Write or update the guide of a merge request with the user's model and save it. An update sends
 * the saved guide and only the diff of the new push, a fraction of what a fresh draft costs. A
 * push that rewrote history, or an unreadable answer from an update, falls back to a fresh draft.
 */
export async function makeGuide({
  queryClient,
  instanceId,
  projectId,
  iid,
  headSha,
  reuse
}: Options): Promise<SavedGuide> {
  const mrKey = mrKeyOf({ instanceId, projectId, iid });
  const [detail, commits, whole] = await Promise.all([
    queryClient.fetchQuery(mergeRequestQuery(instanceId, projectId, iid)),
    queryClient.fetchQuery(mergeRequestCommitsQuery(instanceId, projectId, iid)),
    queryClient.fetchQuery(mergeRequestPatchQuery(instanceId, projectId, iid, headSha))
  ]);
  const files = patchFilesOf(whole);
  const prepared = prepareDiff(queryClient, whole);
  if (prepared.tooBig) throw new Error(prepared.tooBig);
  const names = files.map((file) => file.name);
  const listing = files
    .map((file) => {
      const stats = fileStats(file);
      return `${file.name} (+${stats.added} -${stats.removed})`;
    })
    .join('\n');

  const ask = (system: string, prompt: string) =>
    askAiJson<GuideAnswer>(queryClient, {
      name: 'guide',
      schema: GUIDE_SCHEMA,
      system,
      prompt,
      maxTokens: AI_TOKENS.guide,
      check: (answer) => (answer.steps.length === 0 ? 'steps is empty' : null)
    });

  const read = (parsed: GuideAnswer): SavedGuide => {
    // Keep only files that exist, and put any the model left out in a last step, so nothing is missed.
    const steps: GuideStep[] = parsed.steps.map((step) => ({
      ...step,
      files: step.files.filter((name) => names.includes(name))
    }));
    const placed = new Set(steps.flatMap((step) => step.files));
    const rest = names.filter((name) => !placed.has(name));
    if (rest.length > 0) {
      steps.push({
        title: COPY.mr.guide.restTitle,
        summary: COPY.mr.guide.restSummary,
        files: rest
      });
    }
    return { sha: headSha, steps: steps.filter((step) => step.files.length > 0) };
  };

  const previous = reuse ? loadGuide(queryClient, mrKey) : null;
  if (previous && previous.sha !== headSha) {
    const delta = await queryClient
      .fetchQuery(rangePatchQuery(instanceId, projectId, previous.sha, headSha))
      .catch(() => '');
    if (delta.trim()) {
      const updated = await ask(
        UPDATE_SYSTEM,
        [
          `Title: ${detail.row.title}`,
          `Existing guide:\n${JSON.stringify({ steps: previous.steps })}`,
          `Commits now, oldest first:\n${commits.map((commit) => `${commit.shortSha} ${commit.title}`).join('\n')}`,
          `Changed files now:\n${listing}`,
          `Diff of the new push only:\n${prepareDiff(queryClient, delta).text}`
        ].join('\n\n')
      ).then(read, (error: unknown) => {
        // An update the model could not write falls back to a fresh draft.
        if (error instanceof JsonAnswerError) return null;
        throw error;
      });
      if (updated) {
        storeAi(queryClient, guideKey(mrKey), JSON.stringify(updated));
        return updated;
      }
    }
  }

  const fresh = await ask(
    DRAFT_SYSTEM,
    [
      `Title: ${detail.row.title}`,
      `Description:\n${detail.description || '(none)'}`,
      `Commits, oldest first:\n${commits.map((commit) => `${commit.shortSha} ${commit.title}`).join('\n')}`,
      `Changed files:\n${listing}`,
      skippedNote(prepared.skipped),
      `Diff:\n${prepared.text}`
    ].join('\n\n')
  ).then(read, (error: unknown) => {
    throw error instanceof JsonAnswerError ? new Error(COPY.mr.guide.unreadable) : error;
  });
  storeAi(queryClient, guideKey(mrKey), JSON.stringify(fresh));
  return fresh;
}
