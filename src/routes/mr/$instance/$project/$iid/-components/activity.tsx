import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaTimes } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { Markdown } from '@/components/global/markdown';
import { Button } from '@/components/ui/button';
import { useReviewActions } from '@/hooks/use-review-actions';
import { formatAge } from '@/lib/format';
import type { Discussion, DraftNote, Note } from '@/lib/ipc';
import { toUnixSeconds } from '@/lib/people';
import { discussionsQuery, draftsQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { CommentComposer } from './comment-composer';

export type Context = { instanceId: number; projectId: number; projectPath: string; iid: number };

const copy = COPY.review;

function positionLabel(note: Note | DraftNote['position'] | undefined) {
  const position = note && 'position' in note ? note.position : note;
  if (!position) return null;
  const path = position.newPath || position.oldPath;
  const line = position.newLine ?? position.oldLine;
  return line ? `${path}:${line}` : path;
}

function NoteView({ note, context }: { note: Note; context: Context }) {
  return (
    <div className='flex gap-2.5'>
      <Avatar
        name={note.author.name}
        instanceId={context.instanceId}
        src={note.author.avatarUrl}
        size={26}
        className='mt-0.5'
      />
      <div className='min-w-0 flex-1'>
        <p className='flex items-baseline gap-2 text-[13px]'>
          <span className='font-medium'>{note.author.name}</span>
          <span className='text-xs text-foreground-subtle'>
            {formatAge(toUnixSeconds(note.createdAt))}
          </span>
        </p>
        <Markdown
          source={note.body}
          instanceId={context.instanceId}
          projectId={context.projectId}
          projectPath={context.projectPath}
        />
      </div>
    </div>
  );
}

export function DraftView({
  draft,
  onRemove,
  removing
}: {
  draft: DraftNote;
  onRemove: () => void;
  removing: boolean;
}) {
  return (
    <div className='flex items-start gap-2 rounded-lg bg-warning/8 px-3 py-2 ring-1 ring-warning/20'>
      <span className='mt-0.5 rounded bg-warning/15 px-1.5 py-px text-[10.5px] text-warning'>
        {copy.pending}
      </span>
      <p className='min-w-0 flex-1 text-[13px] leading-5 whitespace-pre-wrap text-foreground-muted'>
        {draft.body}
      </p>
      <button
        type='button'
        aria-label={copy.deleteDraft}
        title={copy.deleteDraft}
        disabled={removing}
        onClick={onRemove}
        className='grid size-5 place-items-center rounded text-foreground-subtle hover:bg-white/8 hover:text-foreground'
      >
        <FaTimes size={9} />
      </button>
    </div>
  );
}

type ThreadProps = { discussion: Discussion; drafts: DraftNote[]; context: Context };

export function Thread({ discussion, drafts, context }: ThreadProps) {
  const actions = useReviewActions(context.instanceId, context.projectId, context.iid);
  const [replying, setReplying] = useState(false);
  const label = positionLabel(discussion.notes[0]);
  return (
    <article
      className={cn(
        'flex flex-col gap-3 rounded-xl bg-well p-3.5 ring-1 ring-white/7',
        discussion.resolved && 'opacity-70'
      )}
    >
      {(label || discussion.resolvable) && (
        <header className='flex items-center gap-2 text-xs text-foreground-subtle'>
          {label && <span className='min-w-0 truncate font-mono'>{label}</span>}
          <span className='flex-1' />
          {discussion.resolvable && (
            <Button
              variant='ghost'
              size='sm'
              disabled={actions.resolve.isPending}
              onClick={() =>
                actions.resolve.mutate({
                  discussionId: discussion.id,
                  resolved: !discussion.resolved
                })
              }
            >
              {discussion.resolved ? copy.unresolve : copy.resolve}
            </Button>
          )}
        </header>
      )}
      {discussion.notes.map((note) => (
        <NoteView key={note.id} note={note} context={context} />
      ))}
      {drafts.map((draft) => (
        <DraftView
          key={draft.id}
          draft={draft}
          removing={actions.removeDraft.isPending}
          onRemove={() => actions.removeDraft.mutate(draft.id)}
        />
      ))}
      {replying ? (
        <CommentComposer
          instanceId={context.instanceId}
          projectId={context.projectId}
          projectPath={context.projectPath}
          pending={actions.comment.isPending || actions.draft.isPending}
          placeholder={copy.replyPlaceholder}
          onCancel={() => setReplying(false)}
          labels={{ draft: copy.addToReview, now: copy.reply }}
          onSubmit={(body, mode) => {
            const input = { body, replyTo: discussion.id };
            if (mode === 'draft') actions.draft.mutate(input);
            else actions.comment.mutate(input);
            setReplying(false);
          }}
        />
      ) : (
        <button
          type='button'
          onClick={() => setReplying(true)}
          className='h-8 rounded-lg bg-inset px-3 text-left text-[13px] text-foreground-subtle ring-1 ring-white/7 transition-colors hover:text-foreground-muted'
        >
          {copy.replyPlaceholder}
        </button>
      )}
    </article>
  );
}

/** The conversation: system events as small lines, threads as cards, then a box for a new comment. */
export function Activity({ context }: { context: Context }) {
  const { instanceId, projectId, iid } = context;
  const { data: discussions = [] } = useQuery(discussionsQuery(instanceId, projectId, iid));
  const { data: drafts = [] } = useQuery(draftsQuery(instanceId, projectId, iid));
  const actions = useReviewActions(instanceId, projectId, iid);

  const events = discussions.filter((discussion) => discussion.notes.every((note) => note.system));
  const threads = discussions.filter((discussion) => discussion.notes.some((note) => !note.system));
  const repliesTo = (id: string) => drafts.filter((draft) => draft.replyTo === id);
  const standalone = drafts.filter((draft) => !draft.replyTo);

  return (
    <section className='flex flex-col gap-3'>
      <h2 className='text-xs font-medium text-foreground-subtle'>{copy.activity}</h2>
      {threads.map((discussion) => (
        <Thread
          key={discussion.id}
          discussion={discussion}
          drafts={repliesTo(discussion.id)}
          context={context}
        />
      ))}
      {events.length > 0 && (
        <ul className='flex flex-col gap-1 border-l border-white/8 pl-3'>
          {events.map((discussion) => (
            <li key={discussion.id} className='text-xs leading-5 text-foreground-subtle'>
              <span className='font-medium text-foreground-muted'>
                {discussion.notes[0].author.name}
              </span>{' '}
              {discussion.notes[0].body.replace(/\n/g, ' ')}
            </li>
          ))}
        </ul>
      )}
      {standalone.map((draft) => (
        <DraftView
          key={draft.id}
          draft={draft}
          removing={actions.removeDraft.isPending}
          onRemove={() => actions.removeDraft.mutate(draft.id)}
        />
      ))}
      <CommentComposer
        instanceId={instanceId}
        projectId={projectId}
        projectPath={context.projectPath}
        pending={actions.comment.isPending || actions.draft.isPending}
        onSubmit={(body, mode) => {
          if (mode === 'draft') actions.draft.mutate({ body });
          else actions.comment.mutate({ body });
        }}
      />
    </section>
  );
}
