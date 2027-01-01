import { type ReactNode } from 'react';

import type { FileDiffMetadata } from '@pierre/diffs';

import type { LineNote } from '@/components/diff/file-section';

import { type Context, DraftView, Thread } from '../-components/activity';
import { CommentComposer } from '../-components/comment-composer';
import type { ChangesPatchState } from './use-changes-patch';

export function useChangesNotes({
  instanceId,
  projectId,
  iid,
  detail,
  whole,
  discussions,
  drafts,
  actions,
  composing,
  setComposing,
  composeLine
}: {
  instanceId: number;
  projectId: number;
  iid: number;
  detail: ChangesPatchState['detail'];
  whole: ChangesPatchState['whole'];
  discussions: ChangesPatchState['discussions'];
  drafts: ChangesPatchState['drafts'];
  actions: ChangesPatchState['actions'];
  composing: ChangesPatchState['composing'];
  setComposing: ChangesPatchState['setComposing'];
  composeLine: ChangesPatchState['composeLine'];
}) {
  const context: Context = {
    instanceId,
    projectId,
    projectPath: detail?.row.projectPath ?? '',
    iid
  };

  /** Threads, pending comments and the comment box that belong under lines of one file. */
  const notesFor = (file: FileDiffMetadata): LineNote[] => {
    if (!detail || !whole) return [];
    const matches = (position: { newPath?: string; oldPath?: string }) =>
      (position.newPath || position.oldPath) === file.name;
    const sideOf = (position: {
      newLine?: number | null;
      oldLine?: number | null;
      startLine?: number | null;
    }) => {
      const start = position.startLine ?? undefined;
      return position.newLine != null
        ? ({ side: 'additions', line: position.newLine, start } as const)
        : position.oldLine != null
          ? ({ side: 'deletions', line: position.oldLine, start } as const)
          : null;
    };
    const buckets = new Map<string, LineNote & { items: ReactNode[] }>();
    const add = (
      side: 'additions' | 'deletions',
      line: number,
      item: ReactNode,
      range?: { start?: number }
    ) => {
      const key = `${side}:${line}`;
      const bucket = buckets.get(key) ?? { side, lineNumber: line, content: null, items: [] };
      // Threads mark their lines, and so does a comment box on several. Pending comments do not.
      if (range) {
        bucket.markLines = true;
        if (range.start !== undefined) {
          bucket.rangeStart = Math.min(bucket.rangeStart ?? range.start, range.start);
        }
      }
      bucket.items.push(item);
      buckets.set(key, bucket);
    };
    for (const discussion of discussions) {
      const position = discussion.notes[0]?.position;
      const place = position && matches(position) ? sideOf(position) : null;
      if (!place) continue;
      add(
        place.side,
        place.line,
        <Thread key={discussion.id} discussion={discussion} drafts={[]} context={context} />,
        { start: place.start }
      );
    }
    for (const draft of drafts) {
      const place = draft.position && matches(draft.position) ? sideOf(draft.position) : null;
      if (!place || draft.replyTo) continue;
      add(
        place.side,
        place.line,
        <DraftView
          key={`draft-${draft.id}`}
          draft={draft}
          removing={actions.removeDraft.isPending}
          onRemove={() => actions.removeDraft.mutate(draft.id)}
        />
      );
    }
    if (composing && composing.path === file.name) {
      add(
        composing.side,
        composing.line,
        <CommentComposer
          key='composer'
          instanceId={instanceId}
          projectId={projectId}
          iid={iid}
          projectPath={context.projectPath}
          pending={actions.comment.isPending || actions.draft.isPending}
          lineText={composeLine}
          onCancel={() => setComposing(null)}
          onSubmit={async (body, mode) => {
            const position = {
              kind: 'line' as const,
              oldPath: file.prevName ?? file.name,
              newPath: file.name,
              oldLine: composing.side === 'deletions' ? composing.line : null,
              newLine: composing.side === 'additions' ? composing.line : null,
              startLine: composing.start ?? null,
              baseSha: detail.baseSha,
              startSha: detail.startSha,
              headSha: detail.headSha
            };
            await actions.send(mode, { body, position });
            setComposing(null);
          }}
        />,
        composing.start === undefined ? undefined : { start: composing.start }
      );
    }
    return [...buckets.values()].map(({ items, ...note }) => ({
      ...note,
      content: <div className='flex flex-col gap-2 bg-inset p-3'>{items}</div>
    }));
  };

  return { context, notesFor };
}

export type ChangesNotesState = ReturnType<typeof useChangesNotes>;
