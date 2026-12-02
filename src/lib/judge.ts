import type { QueryClient } from '@tanstack/react-query';

import { askAi, extractJson } from '@/lib/ai';
import { readCached, removeCached, writeCached } from '@/lib/ai-cache';
import { aiSkipReason, trimForAi } from '@/lib/ai-input';
import { codeAround, type CodeRow } from '@/lib/diff-context';
import { commands, type Note, type NotePosition } from '@/lib/ipc';
import {
  JUDGE_SYSTEM,
  judgeKey,
  judgePrompt,
  numberedWindow,
  parseJudge,
  type JudgeResult
} from '@/lib/judge-model';
import {
  mergeRequestPatchQuery,
  mergeRequestQuery,
  mergeRequestVersionsQuery,
  rangePatchQuery
} from '@/lib/queries';

import { WORK_COPY } from '@/constants';

const copy = WORK_COPY.judge;

/** The newest verdicts kept on disk. */
const CACHE_LIMIT = 150;
/** Rows of the diff before the commented line that the model sees. */
const HUNK_ROWS = 14;
/** Lines of the file either side of the commented line, read at the head commit. */
const WINDOW_RADIUS = 30;

/** A thread, or one pending draft, as the judge reads it. */
export type Judgeable = {
  /** The thread id, or `draft:<id>` for a pending comment. */
  id: string;
  notes: Array<{ author: string; body: string; createdAt?: string }>;
  position: Note['position'] | NotePosition | null;
};

export type JudgeScope = { instanceId: number; projectId: number; iid: number };

export const judgeCacheKey = (scope: JudgeScope, threadId: string, headSha: string) =>
  `${scope.instanceId}:${scope.projectId}:${scope.iid}:${judgeKey(threadId, headSha)}`;

/** A saved verdict for this thread at this head commit, or `null`. */
export function loadJudge(queryClient: QueryClient, key: string): JudgeResult | null {
  const text = readCached(queryClient, 'judgeCache', key);
  if (!text) return null;
  try {
    const data = JSON.parse(text) as JudgeResult;
    return typeof data.verdict === 'string' && typeof data.reasoning === 'string' ? data : null;
  } catch {
    return null;
  }
}

export const forgetJudge = (queryClient: QueryClient, key: string) =>
  removeCached(queryClient, 'judgeCache', key);

const pathOf = (position: Judgeable['position']) =>
  position ? position.newPath || position.oldPath || '' : '';
const lineOf = (position: Judgeable['position']) =>
  position ? (position.newLine ?? position.oldLine ?? null) : null;

function rowsAsDiff(rows: CodeRow[]) {
  return rows
    .filter((row) => row.oldLine !== null || row.newLine !== null)
    .map((row) => {
      const mark = row.kind === 'add' ? '+' : row.kind === 'del' ? '-' : ' ';
      return `${String(row.newLine ?? row.oldLine ?? '').padStart(4)} ${mark} ${row.text}`;
    })
    .join('\n');
}

/** The part of a patch that belongs to one file. */
function fileSection(patch: string, path: string) {
  return (
    patch
      .split(/^(?=diff --git )/m)
      .find((part) =>
        new RegExp(`^diff --git a/.+? b/${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm').test(
          part
        )
      ) ?? ''
  );
}

/**
 * What changed in the file since the comment was written: the diff from the newest version that
 * existed then to the head. `null` when the versions are not known or nothing can be compared.
 */
async function laterChanges(
  queryClient: QueryClient,
  scope: JudgeScope,
  headSha: string,
  path: string,
  commentedAt: string | undefined
): Promise<string | null> {
  if (!commentedAt) return null;
  try {
    const versions = await queryClient.ensureQueryData(
      mergeRequestVersionsQuery(scope.instanceId, scope.projectId, scope.iid)
    );
    const then = versions
      .filter((version) => Date.parse(version.createdAt) <= Date.parse(commentedAt))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
    if (!then) return null;
    if (then.headSha === headSha) return '(none: the comment was written on the head commit)';
    const range = await queryClient.ensureQueryData(
      rangePatchQuery(scope.instanceId, scope.projectId, then.headSha, headSha)
    );
    const section = fileSection(range, path);
    return section ? trimForAi(section, 4000) : '(none: this file did not change in later pushes)';
  } catch {
    return null;
  }
}

/**
 * Judge one comment with the user's model. It reads the diff rows the comment points at, thirty
 * lines of the file either side at the head commit, the replies, and the file's later changes when
 * the versions are known. Secrets and home folders are removed, and a lockfile, binary or generated
 * file is refused, as everywhere else. The verdict is saved by thread and head commit.
 */
export async function judgeComment(
  queryClient: QueryClient,
  scope: JudgeScope,
  thread: Judgeable,
  headSha: string,
  options: { force?: boolean } = {}
): Promise<JudgeResult> {
  const key = judgeCacheKey(scope, thread.id, headSha);
  if (!options.force) {
    const saved = loadJudge(queryClient, key);
    if (saved) return saved;
  }
  const path = pathOf(thread.position);
  if (!path) throw new Error(copy.noCode);
  if (aiSkipReason(path)) throw new Error(copy.tooBig);
  const line = lineOf(thread.position);
  const detail = await queryClient.ensureQueryData(
    mergeRequestQuery(scope.instanceId, scope.projectId, scope.iid)
  );
  const patch = await queryClient.ensureQueryData(
    mergeRequestPatchQuery(scope.instanceId, scope.projectId, scope.iid, headSha)
  );
  const rows = thread.position ? codeAround(patch, path, thread.position, HUNK_ROWS) : null;
  const text =
    line === null
      ? null
      : await queryClient.ensureQueryData({
          queryKey: ['mr-file', scope.instanceId, scope.projectId, headSha, path],
          queryFn: () =>
            commands.getMergeRequestFile(scope.instanceId, scope.projectId, headSha, path),
          staleTime: Infinity
        });
  const hunk = rows ? trimForAi(rowsAsDiff(rows), 5000) : '';
  const window =
    text != null && line !== null ? trimForAi(numberedWindow(text, line, WINDOW_RADIUS), 6000) : '';
  if (!hunk && !window) throw new Error(copy.noCode);
  const later = await laterChanges(queryClient, scope, headSha, path, thread.notes[0]?.createdAt);
  const prompt = judgePrompt({
    path,
    line,
    title: detail.row.title,
    notes: thread.notes.map((note) => ({
      author: note.author,
      body: trimForAi(note.body, 2500)
    })),
    hunk,
    window,
    later
  });
  const answer = await askAi(queryClient, JUDGE_SYSTEM, prompt);
  const parsed = parseJudge(extractJson<unknown>(answer), {
    sha: headSha,
    // A suggestion needs a line on the new side of the file.
    canSuggest: Boolean(thread.position && thread.position.newLine != null)
  });
  if (!parsed) throw new Error(copy.unreadable);
  // The model only saw later changes when we showed them, so it cannot claim more than that.
  const result: JudgeResult = later ? parsed : { ...parsed, addressed: 'unknown' };
  writeCached(queryClient, 'judgeCache', key, JSON.stringify(result), CACHE_LIMIT);
  return result;
}
