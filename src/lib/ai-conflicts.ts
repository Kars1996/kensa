import type { QueryClient } from '@tanstack/react-query';

import { askAi, extractJson } from '@/lib/ai';
import { aiSkipReason, trimForAi } from '@/lib/ai-input';
import type { Segment } from '@/lib/bindings.gen';
import { contextAround, plainLine, type ConflictSegment } from '@/lib/conflicts';

export const CONFLICTS_SYSTEM = `You help a developer merge one conflict in a source file. You are given the conflict only: the common ancestor (when known), the version on the developer's branch ("source"), the version on the target branch ("target"), and a few lines of code before and after it.
Answer with one JSON object and nothing else, in this form:
{"merged": "the text that replaces the whole conflict, without conflict markers", "explanation": "one short sentence on what you kept and why", "confidence": "high" | "medium" | "low"}
Rules: keep the indentation and the line endings style of the code around it. Keep every change that both sides made unless they contradict each other. Never invent code that neither side has, except the glue needed to join them. Say "low" when the two sides disagree about behaviour and a person must decide. Do not repeat the lines before and after the conflict.`;

export type Suggestion = {
  merged: string;
  explanation: string;
  confidence: 'high' | 'medium' | 'low';
};

/** A longest conflict side, in lines, that is sent to a model. A bigger conflict is for a person. */
const MAX_SIDE_LINES = 150;

/** Why a conflict is not sent to a model, or `null` when it is. */
export function suggestSkipReason(path: string, conflict: ConflictSegment): string | null {
  const why = aiSkipReason(path);
  if (why) return why;
  const longest = Math.max(
    conflict.source.length,
    conflict.target.length,
    conflict.base?.length ?? 0
  );
  return longest > MAX_SIDE_LINES ? `the conflict is longer than ${MAX_SIDE_LINES} lines` : null;
}

function block(name: string, lines: string[] | null | undefined) {
  if (!lines) return `${name}: (not known)`;
  const text = trimForAi(lines.map(plainLine).join('\n'), 6000);
  return `${name}:\n\`\`\`\n${text}\n\`\`\``;
}

/** What the model sees: one conflict and up to 20 lines each side of it, never the whole file. */
export function buildConflictPrompt(path: string, segments: Segment[], conflict: ConflictSegment) {
  const around = contextAround(segments, conflict.id, 20);
  return [
    `File: ${path.split('/').pop() ?? path}`,
    block('Lines before the conflict', around.before),
    block('Common ancestor', conflict.base),
    block('Source (the developer’s branch)', conflict.source),
    block('Target', conflict.target),
    block('Lines after the conflict', around.after)
  ].join('\n\n');
}

/** Ask the user's model for a merge of one conflict. `null` when the answer cannot be read. */
export async function suggestResolution(
  queryClient: QueryClient,
  path: string,
  segments: Segment[],
  conflict: ConflictSegment
): Promise<Suggestion | null> {
  const answer = await askAi(
    queryClient,
    CONFLICTS_SYSTEM,
    buildConflictPrompt(path, segments, conflict)
  );
  const found = extractJson<Partial<Suggestion>>(answer);
  if (!found || typeof found.merged !== 'string') return null;
  const confidence =
    found.confidence === 'high' || found.confidence === 'medium' ? found.confidence : 'low';
  return {
    merged: found.merged,
    explanation: typeof found.explanation === 'string' ? found.explanation : '',
    confidence
  };
}
