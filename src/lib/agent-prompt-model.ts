import type { Discussion, DraftNote, NotePosition } from './bindings.gen';
import { codeAround } from './diff-context.ts';

/** One comment in a thread, as plain text. */
export type PromptNote = { author: string; body: string };

/** Where a comment sits. `line` is the last line. `startLine` is the first line of a range. */
export type PromptPlace = {
  path: string | null;
  line: number | null;
  startLine: number | null;
  /** `old` when the comment is on a removed line. */
  side: 'old' | 'new';
};

export type PromptThread = PromptPlace & {
  resolved: boolean;
  notes: PromptNote[];
  /** The code lines at the place, or `null` when the patch and the file do not have them. */
  code: string[] | null;
};

export type PromptDraft = PromptPlace & {
  body: string;
  /** Set when the draft replies in a thread. The text then says so. */
  replyTo: string | null;
  code: string[] | null;
};

export type PromptFacts = {
  title: string;
  mark: string;
  source: string;
  target: string;
  url: string;
  threads: PromptThread[];
  drafts: PromptDraft[];
};

export type PromptOptions = {
  header: string;
  footer: string;
  includeResolved: boolean;
  includeDrafts: boolean;
};

export type PromptWords = {
  request: string;
  branches: (source: string, target: string) => string;
  link: string;
  threads: string;
  drafts: string;
  draftTag: string;
  replyTag: string;
  resolvedTag: string;
  general: string;
  wholeFile: string;
  oldSide: string;
  lines: (start: number, end: number) => string;
  line: (line: number) => string;
  codeMissing: string;
  none: string;
};

/** Files first, in path order. Inside a file, by line. A comment on no file goes last. */
export function byPlace<T extends PromptPlace>(items: T[]): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const x = a.item;
      const y = b.item;
      if ((x.path === null) !== (y.path === null)) return x.path === null ? 1 : -1;
      if (x.path !== null && y.path !== null && x.path !== y.path) {
        return x.path < y.path ? -1 : 1;
      }
      const lineX = x.startLine ?? x.line ?? 0;
      const lineY = y.startLine ?? y.line ?? 0;
      return lineX - lineY || a.index - b.index;
    })
    .map(({ item }) => item);
}

/** The lines of a range, or the one line. A range with the same start and end is one line. */
function whereText(place: PromptPlace, words: PromptWords) {
  if (place.path === null) return words.general;
  const file = `\`${place.path}\``;
  const side = place.side === 'old' ? ` (${words.oldSide})` : '';
  if (place.line === null) return `${file} (${words.wholeFile})`;
  if (place.startLine !== null && place.startLine !== place.line) {
    const first = Math.min(place.startLine, place.line);
    const last = Math.max(place.startLine, place.line);
    return `${file} ${words.lines(first, last)}${side}`;
  }
  return `${file} ${words.line(place.line)}${side}`;
}

/** A fence one backtick longer than any run of backticks inside the code. */
function fenceFor(lines: string[]) {
  const longest = Math.max(
    0,
    ...lines.map((line) => (line.match(/`+/g) ?? []).reduce((m, run) => Math.max(m, run.length), 0))
  );
  return '`'.repeat(Math.max(3, longest + 1));
}

function codeBlock(code: string[] | null, words: PromptWords) {
  if (!code || code.length === 0) return [`_${words.codeMissing}_`];
  const fence = fenceFor(code);
  return [fence, ...code, fence];
}

/** Quote a comment so a reader sees where it starts and ends. */
const quote = (text: string) =>
  text
    .trim()
    .split('\n')
    .map((line) => (line ? `> ${line}` : '>'))
    .join('\n');

/**
 * The prompt for a coding agent: the request, each unresolved thread with its code, the draft
 * comments of the person, and the closing instructions. It uses no network and no model.
 */
export function buildAgentPrompt(
  facts: PromptFacts,
  options: PromptOptions,
  words: PromptWords
): string {
  const threads = byPlace(
    facts.threads.filter((thread) => options.includeResolved || !thread.resolved)
  ).filter((thread) => thread.notes.length > 0);
  const drafts = options.includeDrafts
    ? byPlace(facts.drafts.filter((draft) => draft.body.trim() !== ''))
    : [];

  const out: string[] = [];
  const header = options.header.trim();
  if (header) out.push(header, '');
  out.push(
    `## ${words.request}: ${facts.title}${facts.mark ? ` (${facts.mark})` : ''}`,
    '',
    `- ${words.branches(facts.source, facts.target)}`
  );
  if (facts.url) out.push(`- ${words.link}: ${facts.url}`);

  out.push('', `## ${words.threads} (${threads.length})`);
  if (threads.length === 0) out.push('', words.none);
  threads.forEach((thread, index) => {
    out.push(
      '',
      `### ${index + 1}. ${whereText(thread, words)}${thread.resolved ? ` [${words.resolvedTag}]` : ''}`,
      ''
    );
    if (thread.path !== null && thread.line !== null)
      out.push(...codeBlock(thread.code, words), '');
    thread.notes.forEach((note, at) => {
      out.push(`${at === 0 ? '' : `${words.replyTag} `}**${note.author}**:`, quote(note.body), '');
    });
    out.pop();
  });

  if (options.includeDrafts) {
    out.push('', `## ${words.drafts} (${drafts.length})`);
    if (drafts.length === 0) out.push('', words.none);
    drafts.forEach((draft, index) => {
      const where = whereText(draft, words);
      out.push(
        '',
        `### ${index + 1}. ${where} [${words.draftTag}${draft.replyTo ? `, ${words.replyTag}` : ''}]`,
        ''
      );
      if (draft.path !== null && draft.line !== null) out.push(...codeBlock(draft.code, words), '');
      out.push(quote(draft.body));
    });
  }

  const footer = options.footer.trim();
  if (footer) out.push('', '---', '', footer);
  return `${out.join('\n')}\n`;
}

/** The most code lines quoted for one comment. A longer range is cut to its last lines. */
const MAX_CODE_LINES = 12;

/** The place of a note. A position with no line is a comment on the whole file. */
export function placeOf(position: NotePosition | null): PromptPlace {
  if (!position) return { path: null, line: null, startLine: null, side: 'new' };
  const path = position.newPath || position.oldPath || null;
  const side = position.newLine === null && position.oldLine !== null ? 'old' : 'new';
  const line = position.newLine ?? position.oldLine ?? null;
  return { path, line, startLine: line === null ? null : position.startLine, side };
}

/** The code lines of a place from a unified patch, or `null` when the patch does not have them. */
export function codeAt(patch: string | null, place: PromptPlace): string[] | null {
  if (!patch || place.path === null || place.line === null) return null;
  const count = Math.min(
    MAX_CODE_LINES,
    place.startLine !== null ? Math.abs(place.line - place.startLine) + 1 : 1
  );
  const rows = codeAround(
    patch,
    place.path,
    place.side === 'old' ? { oldLine: place.line } : { newLine: place.line },
    count
  );
  return rows && rows.length > 0 ? rows.map((row) => row.text) : null;
}

/** Threads and drafts of a request in the shape the prompt builder wants. */
export function promptParts(
  discussions: Discussion[],
  drafts: DraftNote[],
  patch: string | null
): { threads: PromptThread[]; drafts: PromptDraft[] } {
  const real = discussions.filter((thread) => thread.notes.length > 0 && !thread.notes[0].system);
  const threads: PromptThread[] = [];
  for (const thread of real) {
    const notes = thread.notes.filter((note) => !note.system);
    const place = placeOf(notes[0]?.position ?? null);
    // A plain comment on the request has no resolve state and is not review feedback.
    if (!thread.resolvable && place.path === null) continue;
    threads.push({
      ...place,
      resolved: thread.resolved,
      notes: notes.map((note) => ({ author: note.author.name, body: note.body })),
      code: codeAt(patch, place)
    });
  }
  const own = drafts.map((draft) => {
    const parent = draft.replyTo ? real.find((thread) => thread.id === draft.replyTo) : undefined;
    const place = placeOf(draft.position ?? parent?.notes[0]?.position ?? null);
    return { ...place, body: draft.body, replyTo: draft.replyTo, code: codeAt(patch, place) };
  });
  return { threads, drafts: own };
}
