import { useMemo, useState, type ReactNode } from 'react';

import type { FileDiffMetadata } from '@pierre/diffs';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { PatchView } from '@/components/diff/lazy-patch-view';
import {
  fileAnchor,
  fileStats,
  patchTotals,
  splitPath,
  usePatchFiles
} from '@/components/diff/patch-stats';
import type { LineNote } from '@/components/diff/patch-view';
import { scrollToFile } from '@/components/diff/scroll-to-file';
import { useReviewActions } from '@/hooks/use-review-actions';
import { useSetting } from '@/hooks/use-setting';
import { mergeRequestFileLoader } from '@/lib/mr-file-loader';
import {
  discussionsQuery,
  draftsQuery,
  mergeRequestPatchQuery,
  mergeRequestQuery
} from '@/lib/queries';

import { COPY } from '@/constants';

import { type Context, DraftView, Thread } from './-components/activity';
import { CommentComposer } from './-components/comment-composer';

export const Route = createFileRoute('/mr/$instance/$project/$iid/changes')({
  component: ChangesPage
});

const GROUP = 'mr';

function ChangesPage() {
  const params = Route.useParams();
  const instanceId = Number(params.instance);
  const projectId = Number(params.project);
  const iid = Number(params.iid);
  const [diffStyle] = useSetting('diffStyle');
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const headSha = detail?.headSha ?? '';
  // The patch waits for the head commit, so it can be cached by that commit.
  const { data: patch, isError } = useQuery({
    ...mergeRequestPatchQuery(instanceId, projectId, iid, headSha),
    enabled: Boolean(detail)
  });
  const { data: discussions = [] } = useQuery(discussionsQuery(instanceId, projectId, iid));
  const { data: drafts = [] } = useQuery(draftsQuery(instanceId, projectId, iid));
  const actions = useReviewActions(instanceId, projectId, iid);
  const [composing, setComposing] = useState<{
    path: string;
    side: 'additions' | 'deletions';
    line: number;
  } | null>(null);
  const files = usePatchFiles(patch);
  const totals = patchTotals(files);
  const loader = useMemo(
    () =>
      detail
        ? mergeRequestFileLoader(instanceId, projectId, detail.baseSha, detail.headSha)
        : undefined,
    [detail, instanceId, projectId]
  );

  const context: Context = {
    instanceId,
    projectId,
    projectPath: detail?.row.projectPath ?? '',
    iid
  };

  /** Threads, pending comments and the comment box that belong under lines of one file. */
  const notesFor = (file: FileDiffMetadata): LineNote[] => {
    if (!detail) return [];
    const matches = (position: { newPath?: string; oldPath?: string }) =>
      (position.newPath || position.oldPath) === file.name;
    const sideOf = (position: { newLine?: number | null; oldLine?: number | null }) =>
      position.newLine != null
        ? ({ side: 'additions', line: position.newLine } as const)
        : position.oldLine != null
          ? ({ side: 'deletions', line: position.oldLine } as const)
          : null;
    const buckets = new Map<string, LineNote & { items: ReactNode[] }>();
    const add = (side: 'additions' | 'deletions', line: number, item: ReactNode) => {
      const key = `${side}:${line}`;
      const bucket = buckets.get(key) ?? { side, lineNumber: line, content: null, items: [] };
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
        <Thread key={discussion.id} discussion={discussion} drafts={[]} context={context} />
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
          projectPath={context.projectPath}
          pending={actions.comment.isPending || actions.draft.isPending}
          onCancel={() => setComposing(null)}
          onSubmit={(body, mode) => {
            const position = {
              oldPath: file.prevName ?? file.name,
              newPath: file.name,
              oldLine: composing.side === 'deletions' ? composing.line : null,
              newLine: composing.side === 'additions' ? composing.line : null,
              baseSha: detail.baseSha,
              startSha: detail.startSha,
              headSha: detail.headSha
            };
            if (mode === 'draft') actions.draft.mutate({ body, position });
            else actions.comment.mutate({ body, position });
            setComposing(null);
          }}
        />
      );
    }
    return [...buckets.values()].map(({ items, ...note }) => ({
      ...note,
      content: <div className='flex flex-col gap-2 bg-inset p-3'>{items}</div>
    }));
  };

  if (isError) return <p className='p-6 text-[13px] text-negative'>{COPY.mr.loadFailed}</p>;
  if (patch === undefined) {
    return <p className='p-6 text-[13px] text-foreground-subtle'>{COPY.mr.loading}</p>;
  }
  if (files.length === 0) {
    return <p className='p-6 text-[13px] text-foreground-subtle'>{COPY.mr.noChanges}</p>;
  }

  return (
    <div className='flex min-h-0 flex-1'>
      <aside className='flex w-[300px] shrink-0 flex-col shadow-[inset_-1px_0_0_rgba(255,255,255,0.06)]'>
        <p className='flex items-center gap-3 px-4 pt-3 pb-2 text-xs text-foreground-subtle'>
          <span>{COPY.localRepo.fileCount(files.length)}</span>
          <span className='font-mono'>
            <span className='text-positive'>+{totals.added}</span>{' '}
            <span className='text-negative'>−{totals.removed}</span>
          </span>
        </p>
        <ul className='min-h-0 flex-1 overflow-y-auto px-2 pb-3'>
          {files.map((file) => {
            const stats = fileStats(file);
            const { dir, name } = splitPath(file.name);
            return (
              <li key={`${file.prevName ?? ''}>${file.name}`}>
                <button
                  type='button'
                  onClick={() => scrollToFile(fileAnchor(GROUP, file.name))}
                  className='flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] transition-colors hover:bg-white/4'
                >
                  <span className='min-w-0 flex-1 truncate'>
                    <span className='font-medium'>{name}</span>
                    <span className='ml-1.5 text-xs text-foreground-subtle'>{dir}</span>
                  </span>
                  {stats.added > 0 && (
                    <span className='font-mono text-xs text-positive'>+{stats.added}</span>
                  )}
                  {stats.removed > 0 && (
                    <span className='font-mono text-xs text-negative'>−{stats.removed}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
      <section
        id='diff-scroll'
        className='flex min-w-0 flex-1 flex-col overflow-y-auto [overflow-anchor:none]'
      >
        <PatchView
          patch={patch}
          group={GROUP}
          diffStyle={diffStyle}
          loadFiles={loader}
          notesFor={notesFor}
          onLineComment={(file, side, line) => setComposing({ path: file.name, side, line })}
        />
      </section>
    </div>
  );
}
