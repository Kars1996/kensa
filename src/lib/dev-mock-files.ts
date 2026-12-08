import type { CommentPosition, Discussion, Note } from '@/lib/bindings.gen';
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

const threads: Discussion[] = [FILE_THREAD];

export function fileCommentFixtures(command: string, args: Record<string, unknown>): unknown {
  if (command === 'get_merge_request_patch') return PATCH;
  if (command === 'get_discussions') return threads;
  if (command === 'get_draft_notes') return [];
  if (command === 'get_merge_request_file') return 'export function limit() {}\n';
  if (command === 'post_diff_comment') {
    const position = args.position as CommentPosition;
    const next = threads.length + 41;
    threads.push({
      id: String(next),
      resolvable: true,
      resolved: false,
      notes: [
        note(next, String(args.body), {
          oldPath: position.oldPath,
          newPath: position.newPath,
          oldLine: position.kind === 'file' ? null : position.oldLine,
          newLine: position.kind === 'file' ? null : position.newLine,
          startLine: null
        })
      ]
    });
    return null;
  }
  return NOT_HANDLED;
}
