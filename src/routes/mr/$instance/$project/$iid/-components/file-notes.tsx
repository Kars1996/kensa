import { useQuery } from '@tanstack/react-query';

import { discussionsQuery, draftsQuery, mergeRequestQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { fileDrafts, filePosition, fileThreads } from '../-lib/file-comments';
import { useReviewActions } from '../-lib/use-review-actions';
import { type Context, DraftView, Thread } from './activity';
import { CommentComposer } from './comment-composer';

type Props = {
  context: Context;
  /** The file of the diff, as the patch names it. */
  file: { name: string; prevName?: string };
  /** Whether the comment box for a new file comment is open. */
  composing: boolean;
  onClose: () => void;
};

/**
 * The comments that are on a whole file: its threads, its pending comments, and the box for a new
 * one. It sits at the top of the file in the diff, before the first hunk. It draws nothing when
 * there is nothing to show.
 */
export function FileNotes({ context, file, composing, onClose }: Props) {
  const { instanceId, projectId, iid } = context;
  const { data: discussions = [] } = useQuery(discussionsQuery(instanceId, projectId, iid));
  const { data: drafts = [] } = useQuery(draftsQuery(instanceId, projectId, iid));
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const actions = useReviewActions(instanceId, projectId, iid);
  const threads = fileThreads(discussions, file.name);
  const pending = fileDrafts(drafts, file.name);
  if (threads.length === 0 && pending.length === 0 && !composing) return null;
  return (
    <div
      data-file-notes={file.name}
      className='flex flex-col gap-2 bg-inset p-3'
      aria-label={COPY.fileComments.section}
    >
      {threads.map((discussion) => (
        <Thread key={discussion.id} discussion={discussion} drafts={[]} context={context} />
      ))}
      {pending.map((draft) => (
        <DraftView
          key={`draft-${draft.id}`}
          draft={draft}
          removing={actions.removeDraft.isPending}
          onRemove={() => actions.removeDraft.mutate(draft.id)}
        />
      ))}
      {composing && detail && (
        <CommentComposer
          instanceId={instanceId}
          projectId={projectId}
          iid={iid}
          projectPath={context.projectPath}
          pending={actions.comment.isPending || actions.draft.isPending}
          placeholder={COPY.fileComments.placeholder}
          onCancel={onClose}
          onSubmit={(body, mode) => {
            const position = filePosition(file, detail);
            if (mode === 'draft') actions.draft.mutate({ body, position });
            else actions.comment.mutate({ body, position });
            onClose();
          }}
        />
      )}
    </div>
  );
}
