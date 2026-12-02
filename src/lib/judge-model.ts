export const VERDICTS = ['valid', 'partly', 'unclear', 'already-addressed', 'nit'] as const;
export type Verdict = (typeof VERDICTS)[number];
export type JudgeConfidence = 'high' | 'medium' | 'low';

export type JudgeAction =
  /** Replacement for the commented line(s), as a suggestion block. */
  | { kind: 'change'; code: string }
  | { kind: 'reply'; text: string }
  | { kind: 'ask'; text: string }
  | { kind: 'none' };

export type JudgeResult = {
  verdict: Verdict;
  /** A model never gets to be certain, so there is no top level above `high`. */
  confidence: JudgeConfidence;
  reasoning: string;
  action: JudgeAction;
  /** Whether later commits seem to have fixed what the comment asks for. */
  addressed: 'yes' | 'no' | 'unknown';
  /** The head commit it was judged at. */
  sha: string;
};

/**
 * The shape of the answer, as a JSON schema. The prompt below states the same shape in words. A
 * structured-output call can take this object as it is.
 */
export const JUDGE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'confidence', 'reasoning', 'action', 'addressed'],
  properties: {
    verdict: { type: 'string', enum: [...VERDICTS] },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    reasoning: { type: 'string', maxLength: 700 },
    action: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'text'],
      properties: {
        kind: { type: 'string', enum: ['change', 'reply', 'ask', 'none'] },
        text: { type: 'string', maxLength: 2000 }
      }
    },
    addressed: { type: 'string', enum: ['yes', 'no', 'unknown'] }
  }
} as const;

export const JUDGE_SYSTEM = `You judge one review comment on a merge request, for the person who must decide what to do with it. You can be wrong, so stay modest.
You get the comment and its replies, the diff lines it points at, the file around them at the head commit, and sometimes what changed in that file since the comment was written.
Reply with only one JSON object, no other text:
{"verdict":"valid"|"partly"|"unclear"|"already-addressed"|"nit","confidence":"high"|"medium"|"low","reasoning":string,"action":{"kind":"change"|"reply"|"ask"|"none","text":string},"addressed":"yes"|"no"|"unknown"}
Rules:
- "valid": the comment is right about the code you see. "partly": right in part, or right with a caveat. "unclear": you cannot tell, or the comment is not about the code. "already-addressed": the code now does what the comment asks. "nit": style or taste, not a defect.
- "reasoning" is two or three plain sentences. Cite the code you saw: a line, a name or a value. Do not praise and do not repeat the comment.
- "confidence" is "high" only when the code settles it. Never claim certainty.
- "action": "change" gives the replacement for the commented line(s) in "text", code only, when you are sure of it. "reply" gives a short reply the reviewer or the author could post. "ask" gives one question for the commenter when the point is unclear. Otherwise "none" with an empty text.
- "addressed" is "yes" only when the later changes you were shown fix the point, "no" when they were shown and do not, "unknown" when you saw none.
- Never invent code or files you were not shown. Plain words, no emoji.`;

const MAX_REASONING = 700;
const MAX_TEXT = 2000;

const isVerdict = (value: unknown): value is Verdict =>
  typeof value === 'string' && (VERDICTS as readonly string[]).includes(value);

/**
 * The model's answer made safe to show. A bad verdict becomes `unclear`, a missing confidence
 * becomes `low`, a `change` with no code or no line to attach it to is dropped, and the lengths are
 * capped. `null` when there is no answer worth showing at all.
 */
export function parseJudge(
  raw: unknown,
  options: { sha: string; canSuggest: boolean }
): JudgeResult | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const answer = raw as Record<string, unknown>;
  const reasoning = typeof answer.reasoning === 'string' ? answer.reasoning.trim() : '';
  if (!reasoning) return null;
  const confidence: JudgeConfidence =
    answer.confidence === 'high' || answer.confidence === 'medium' ? answer.confidence : 'low';
  const given = (answer.action ?? {}) as { kind?: unknown; text?: unknown };
  const text = typeof given.text === 'string' ? given.text.trim().slice(0, MAX_TEXT) : '';
  let action: JudgeAction = { kind: 'none' };
  if (text) {
    if (given.kind === 'change' && options.canSuggest) action = { kind: 'change', code: text };
    else if (given.kind === 'reply') action = { kind: 'reply', text };
    else if (given.kind === 'ask') action = { kind: 'ask', text };
    // A change the comment has no line for becomes a reply that shows the code.
    else if (given.kind === 'change') action = { kind: 'reply', text: `\`\`\`\n${text}\n\`\`\`` };
  }
  return {
    verdict: isVerdict(answer.verdict) ? answer.verdict : 'unclear',
    confidence,
    reasoning: reasoning.slice(0, MAX_REASONING),
    action,
    addressed:
      answer.addressed === 'yes' || answer.addressed === 'no' ? answer.addressed : 'unknown',
    sha: options.sha
  };
}

/** The suggestion block a `change` action becomes in a comment. */
export const suggestionBlock = (code: string) => `\`\`\`suggestion\n${code}\n\`\`\``;

/** Lines `line ± radius` of a file, numbered, so a model can cite a line. */
export function numberedWindow(text: string, line: number, radius = 30): string {
  const lines = text.split(/\r?\n/);
  const from = Math.max(1, line - radius);
  const to = Math.min(lines.length, line + radius);
  const out: string[] = [];
  for (let number = from; number <= to; number += 1) {
    out.push(`${String(number).padStart(4)}  ${lines[number - 1] ?? ''}`);
  }
  return out.join('\n');
}

export type JudgeInput = {
  path: string;
  line: number | null;
  /** The comment first, then replies, oldest first. */
  notes: Array<{ author: string; body: string }>;
  /** The diff rows up to the comment, as unified diff text. */
  hunk: string;
  /** The file around the line at the head commit. */
  window: string;
  /** What changed in this file since the comment, when it is known. */
  later: string | null;
  title: string;
};

/** The prompt for one comment. Every part is already cut to size by the caller. */
export function judgePrompt(input: JudgeInput): string {
  const where = input.line ? `${input.path}:${input.line}` : `${input.path} (whole file)`;
  const thread = input.notes
    .map((note, index) => `${index === 0 ? 'Comment' : 'Reply'} by ${note.author}:\n${note.body}`)
    .join('\n\n');
  return [
    `Merge request: ${input.title}`,
    `The comment is on ${where}.`,
    thread,
    input.hunk ? `Diff lines it points at:\n${input.hunk}` : 'No diff lines were found for it.',
    input.window
      ? `The file around that line at the head commit:\n${input.window}`
      : 'The file was not read.',
    input.later
      ? `What changed in this file since the comment was written:\n${input.later}`
      : 'No change since the comment was written was shown to you, so "addressed" is "unknown".'
  ].join('\n\n');
}

/** The key a verdict is saved under. A new head commit is a new key, so an old verdict never lingers. */
export const judgeKey = (threadId: string, headSha: string) =>
  `${headSha.slice(0, 12)}:${threadId}`;

export type Counts = {
  valid: number;
  partly: number;
  unclear: number;
  addressed: number;
  nit: number;
};

/** How a batch turned out. A `partly` counts with the valid ones' neighbours, not with them. */
export function summarize(results: JudgeResult[]): Counts {
  const counts: Counts = { valid: 0, partly: 0, unclear: 0, addressed: 0, nit: 0 };
  for (const result of results) {
    if (result.verdict === 'already-addressed') counts.addressed += 1;
    else counts[result.verdict] += 1;
  }
  return counts;
}

/**
 * Run `work` over `items`, at most `limit` at a time, in order. A failure of one item does not
 * stop the rest. `stopped` is read before each start, so a cancel lets running items finish and
 * starts no more.
 */
export async function runPool<T, R>(
  items: T[],
  limit: number,
  work: (item: T, index: number) => Promise<R>,
  hooks: { stopped?: () => boolean; onDone?: (done: number, total: number) => void } = {}
): Promise<Array<{ ok: true; value: R } | { ok: false; error: unknown } | null>> {
  const results: Array<{ ok: true; value: R } | { ok: false; error: unknown } | null> = items.map(
    () => null
  );
  let next = 0;
  let done = 0;
  const lane = async () => {
    while (next < items.length && !hooks.stopped?.()) {
      const index = next;
      next += 1;
      try {
        results[index] = { ok: true, value: await work(items[index], index) };
      } catch (error) {
        results[index] = { ok: false, error };
      }
      done += 1;
      hooks.onDone?.(done, items.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, lane));
  return results;
}
