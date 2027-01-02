import type {
  CommentPosition,
  Discussion,
  DraftNote,
  Note,
  ThreadStatus
} from '@/lib/bindings.gen';
import { NOT_HANDLED } from '@/lib/dev-mock-checks';

/**
 * Development only. In the `?fixtures` browser mode the request page has a small diff and one
 * comment on a whole file, so the file comment screens can be seen without a Tauri core. A new
 * comment is added to the list. Open `/mr/9001/7777/311/changes`.
 */
const PATCH = `diff --git a/src/limit.ts b/src/limit.ts
new file mode 100644
index 0000000..2222222
--- /dev/null
+++ b/src/limit.ts
@@ -0,0 +1,5 @@
+export function limit(token: string) {
+  const base = 100;
+  return token.startsWith('pro_') ? base * 10 : base;
+}
+export const WINDOW_SECS = 60;
diff --git a/docs/limits.md b/docs/limits.md
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/docs/limits.md
@@ -0,0 +1,3 @@
+# Limits
+
+Each token may make 100 calls a minute.
`;

const author = { id: 2, name: 'Ada Lovelace', username: 'ada', avatarUrl: null };

const note = (id: number, body: string, position: Note['position']): Note => ({
  id,
  remoteId: String(id),
  author,
  body,
  createdAt: '2026-10-02T10:00:00Z',
  system: false,
  resolvable: true,
  resolved: false,
  position,
  role: null
});

/** A thread on the whole of `docs/limits.md`: a path and no line. */
const FILE_THREAD: Discussion = {
  id: '41',
  resolvable: true,
  resolved: false,
  status: 'pending',
  notes: [
    note(41, 'Can we move this page under the API docs?', {
      oldPath: 'docs/limits.md',
      newPath: 'docs/limits.md',
      oldLine: null,
      newLine: null,
      startLine: null
    })
  ]
};

/** A suggested change on two lines, as Azure DevOps keeps it: the thread has the range. */
const SUGGESTION_THREAD: Discussion = {
  id: '40',
  resolvable: true,
  resolved: false,
  status: 'active',
  notes: [
    note(
      40,
      'Name the multiplier:\n\n```suggestion\n  const base = 100;\n  const proFactor = 10;\n  return token.startsWith("pro_") ? base * proFactor : base;\n```',
      {
        oldPath: 'src/limit.ts',
        newPath: 'src/limit.ts',
        oldLine: null,
        newLine: 3,
        startLine: 2
      }
    )
  ]
};

const threads: Discussion[] = [FILE_THREAD, SUGGESTION_THREAD];
let drafts: Array<DraftNote & { sent: CommentPosition | null }> = [];
let nextId = 42;

const placeOf = (position: CommentPosition): Note['position'] => ({
  oldPath: position.oldPath,
  newPath: position.newPath,
  oldLine: position.kind === 'file' ? null : position.oldLine,
  newLine: position.kind === 'file' ? null : position.newLine,
  startLine: position.kind === 'file' ? null : position.startLine
});

function post(body: string, position: CommentPosition | null) {
  const id = nextId++;
  threads.push({
    id: String(id),
    resolvable: true,
    resolved: false,
    status: 'active',
    notes: [note(id, body, position && placeOf(position))]
  });
}

function setStatus(id: unknown, status: ThreadStatus) {
  const thread = threads.find((item) => item.id === id);
  if (!thread) return;
  thread.status = status;
  thread.resolved = status !== 'active' && status !== 'pending';
}

export function fileCommentFixtures(command: string, args: Record<string, unknown>): unknown {
  const position = (args.position ?? null) as CommentPosition | null;
  switch (command) {
    case 'get_merge_request_patch':
      return PATCH;
    case 'get_discussions':
      return structuredClone(threads);
    case 'get_draft_notes':
      return structuredClone(drafts);
    case 'get_merge_request_file':
      return (
        PATCH.split('diff --git')
          .find((part) => part.includes(`b/${String(args.path)}`))
          ?.split('\n')
          .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
          .map((line) => line.slice(1))
          .join('\n') ?? null
      );
    case 'post_diff_comment':
      post(String(args.body), position);
      return null;
    case 'add_draft_note':
      drafts.push({
        id: nextId++,
        body: String(args.body),
        position: position && placeOf(position),
        replyTo: (args.replyTo ?? null) as string | null,
        sent: position
      });
      return null;
    case 'delete_draft_note':
      drafts = drafts.filter((draft) => draft.id !== args.draftId);
      return null;
    case 'submit_review':
      for (const draft of drafts) post(draft.body, draft.sent);
      drafts = [];
      // The request itself comes from the review fixtures, which the page then reads again.
      return NOT_HANDLED;
    case 'resolve_thread':
      setStatus(args.discussionId, args.resolved ? 'fixed' : 'active');
      return null;
    case 'set_thread_status':
      setStatus(args.discussionId, args.status as ThreadStatus);
      return null;
    case 'apply_suggestion':
      return null;
    default:
      return NOT_HANDLED;
  }
}
