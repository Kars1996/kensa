import { useMemo, useState, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import {
  FaCheck,
  FaChevronDown,
  FaCircle,
  FaCodeBranch,
  FaRegFileAlt,
  FaTimes
} from 'react-icons/fa';

import { PatchView } from '@/components/diff/lazy-patch-view';
import { Avatar } from '@/components/global/avatar';
import { Markdown } from '@/components/global/markdown';
import { Button } from '@/components/ui/button';
import { useReviewActions } from '@/hooks/use-review-actions';
import { addedLines, codeAround, miniPatch, windowRows } from '@/lib/diff-context';
import { formatAge } from '@/lib/format';
import { commands, type Discussion, type DraftNote, type Note } from '@/lib/ipc';
import { toUnixSeconds } from '@/lib/people';
import {
  discussionsQuery,
  draftsQuery,
  mergeRequestPatchQuery,
  mergeRequestQuery
} from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { CommentComposer } from './comment-composer';

export type Context = { instanceId: number; projectId: number; projectPath: string; iid: number };

const copy = COPY.review;

type Filter = 'all' | 'comments' | 'open';

function lineOf(position: Note['position'] | DraftNote['position']) {
  if (!position) return null;
  return position.newLine ?? position.oldLine ?? null;
}

function pathOf(position: Note['position'] | DraftNote['position']) {
  if (!position) return null;
  return position.newPath || position.oldPath || null;
}

const CONTEXT_RADIUS = 15;

/**
 * The code a thread is about, drawn by the diff renderer so it is highlighted like the diff.
 * It starts with the few lines of the hunk. A button widens it to 15 lines either side, read
 * from the file at the head commit.
 */
function CodeContext({
  position,
  context
}: {
  position: NonNullable<Note['position']>;
  context: Context;
}) {
  const { instanceId, projectId, iid } = context;
  const [wide, setWide] = useState(false);
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const headSha = detail?.headSha ?? '';
  const { data: patch } = useQuery({
    ...mergeRequestPatchQuery(instanceId, projectId, iid, headSha),
    enabled: Boolean(detail)
  });
  const path = pathOf(position);
  const newLine = position.newLine ?? null;
  const { data: text } = useQuery({
    queryKey: ['mr-file', instanceId, projectId, headSha, path],
    queryFn: () => commands.getMergeRequestFile(instanceId, projectId, headSha, path ?? ''),
    enabled: wide && Boolean(path) && headSha !== '',
    staleTime: Infinity
  });

  const near = patch && path ? codeAround(patch, path, position) : null;
  const rows =
    wide && text && path && newLine !== null
      ? windowRows(text, newLine, addedLines(patch ?? '', path), CONTEXT_RADIUS)
      : near;
  const mini = useMemo(
    () => (rows?.length && path ? miniPatch(path, rows) : undefined),
    [rows, path]
  );
  if (!mini) return null;
  // A comment on a removed line has no line in the head file to widen around.
  const canWiden = newLine !== null;
  return (
    <div className='shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]'>
      <PatchView
        patch={mini}
        group={`thread-${path}-${newLine}-${wide}`}
        diffStyle='unified'
        collapsible={false}
        bare
      />
      {canWiden && (
        <button
          type='button'
          onClick={() => setWide((value) => !value)}
          className='flex h-7 w-full items-center justify-center gap-1.5 bg-inset text-xs text-foreground-subtle transition-colors hover:text-foreground'
        >
          <FaChevronDown size={9} className={cn('transition-transform', wide && 'rotate-180')} />
          {wide ? copy.lessContext : copy.moreContext(CONTEXT_RADIUS)}
        </button>
      )}
    </div>
  );
}

function NoteView({ note, context }: { note: Note; context: Context }) {
  return (
    <div className='flex gap-3 px-4 py-3.5'>
      <Avatar
        name={note.author.name}
        instanceId={context.instanceId}
        src={note.author.avatarUrl}
        size={28}
      />
      <div className='min-w-0 flex-1'>
        <div className='flex items-baseline gap-2'>
          <span className='font-semibold'>{note.author.name}</span>
          <span className='text-xs text-foreground-subtle'>
            {formatAge(toUnixSeconds(note.createdAt))} ago
          </span>
        </div>
        <Markdown
          source={note.body}
          instanceId={context.instanceId}
          projectId={context.projectId}
          projectPath={context.projectPath}
          className='mt-1 text-[14px] leading-[22px] text-[#E4E2DC]'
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
    <div className='flex items-start gap-2.5 bg-warning/6 px-4 py-3'>
      <span className='mt-0.5 shrink-0 rounded bg-warning/15 px-1.5 py-px text-[10.5px] text-warning'>
        {copy.pending}
      </span>
      <p className='min-w-0 flex-1 text-[13.5px] leading-5 whitespace-pre-wrap text-foreground-muted'>
        {draft.body}
      </p>
      <button
        type='button'
        aria-label={copy.deleteDraft}
        data-tip={copy.deleteDraft}
        disabled={removing}
        onClick={onRemove}
        className='grid size-5 place-items-center rounded text-foreground-subtle transition-colors hover:bg-white/8 hover:text-foreground'
      >
        <FaTimes size={9} />
      </button>
    </div>
  );
}

type ThreadProps = {
  discussion: Discussion;
  drafts: DraftNote[];
  context: Context;
  /** Show the code the thread is on. The diff page already has it beside the thread. */
  showCode?: boolean;
};

/** A thread as a card: the file and line on top when it is on the diff, then the notes, then a reply. */
export function Thread({ discussion, drafts, context, showCode }: ThreadProps) {
  const actions = useReviewActions(context.instanceId, context.projectId, context.iid);
  const [replying, setReplying] = useState(false);
  const first = discussion.notes[0];
  const path = pathOf(first?.position);
  const line = lineOf(first?.position);
  return (
    <article
      className={cn(
        'overflow-hidden rounded-[14px] bg-[#1A1A19] shadow-[0_0_0_1px_rgba(255,255,255,0.08)]',
        discussion.resolved && 'opacity-75'
      )}
    >
      {path && (
        <header className='flex h-[38px] items-center gap-2 bg-inset px-4 shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]'>
          <FaRegFileAlt size={11} className='shrink-0 text-foreground-subtle' />
          <span className='min-w-0 flex-1 truncate font-mono text-xs'>{path}</span>
          {line && <span className='text-xs text-foreground-subtle'>Line {line}</span>}
        </header>
      )}
      {showCode && first?.position && <CodeContext position={first.position} context={context} />}
      <div className='divide-y divide-white/6'>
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
      </div>
      <footer className='border-t border-white/6 p-2.5'>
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
          <div className='flex items-center gap-2'>
            <button
              type='button'
              onClick={() => setReplying(true)}
              className='h-8 flex-1 rounded-lg bg-inset px-3 text-left text-[13px] text-foreground-subtle ring-1 ring-white/7 transition-colors hover:text-foreground-muted'
            >
              {copy.replyPlaceholder}
            </button>
            {discussion.resolvable && (
              <Button
                variant='secondary'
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
          </div>
        )}
      </footer>
    </article>
  );
}

/** The icon and colour for a system event, chosen from what GitLab wrote. */
function eventIcon(body: string): { icon: ReactNode; tone: string } {
  const text = body.toLowerCase();
  if (text.includes('approved')) return { icon: <FaCheck size={10} />, tone: 'text-positive' };
  if (text.includes('merged')) return { icon: <FaCodeBranch size={10} />, tone: 'text-[#B16CEA]' };
  if (text.includes('commit') || text.includes('push')) {
    return { icon: <FaCodeBranch size={10} />, tone: 'text-foreground-muted' };
  }
  if (text.includes('flag') || text.includes('conflict')) {
    return { icon: <FaCircle size={6} />, tone: 'text-flag' };
  }
  return { icon: <FaCircle size={6} />, tone: 'text-foreground-muted' };
}

/** GitLab sometimes adds an HTML list to a system note. Keep the first line, as plain text. */
function eventText(body: string) {
  return body
    .split('\n')[0]
    .replace(/<[^>]*>/g, '')
    .trim();
}

/** One line on the timeline: an icon in a ring, then "Name did something · 2 d". */
function TimelineEvent({ discussion }: { discussion: Discussion }) {
  const note = discussion.notes[0];
  const { icon, tone } = eventIcon(note.body);
  return (
    <div className='relative flex items-start gap-3.5 py-[7px]'>
      <span
        className={cn(
          'relative z-10 grid size-[26px] shrink-0 place-items-center rounded-full bg-inset shadow-[0_0_0_1px_rgba(255,255,255,0.1),0_0_0_4px_var(--inset)]',
          tone
        )}
      >
        {icon}
      </span>
      <p className='min-w-0 flex-1 pt-1 text-[13.5px] text-foreground-muted'>
        <span className='text-foreground'>{note.author.name}</span> {eventText(note.body)}
        <span className='text-foreground-subtle'>
          {' '}
          · {formatAge(toUnixSeconds(note.createdAt))}
        </span>
      </p>
    </div>
  );
}

function FilterSeg({
  value,
  openCount,
  onChange
}: {
  value: Filter;
  openCount: number;
  onChange: (value: Filter) => void;
}) {
  const options: Array<{ value: Filter; label: string }> = [
    { value: 'all', label: copy.filters.everything },
    { value: 'comments', label: copy.filters.comments },
    { value: 'open', label: copy.filters.openThreads }
  ];
  return (
    <div className='inline-flex gap-0.5 rounded-[10px] bg-well p-[3px] ring-1 ring-white/7'>
      {options.map((option) => (
        <button
          key={option.value}
          type='button'
          onClick={() => onChange(option.value)}
          className={cn(
            'inline-flex h-[26px] items-center gap-1.5 rounded-[7px] px-3 text-[12.5px] font-medium text-foreground-muted transition-colors hover:text-foreground',
            value === option.value &&
              'bg-secondary text-foreground shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06),inset_0_1px_0_rgba(255,255,255,0.06)]'
          )}
        >
          {option.label}
          {option.value === 'open' && openCount > 0 && (
            <span className='text-warning tabular-nums'>{openCount}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/** The conversation as a timeline: events as lines, threads as cards, then a box for a new comment. */
export function Activity({ context }: { context: Context }) {
  const { instanceId, projectId, iid } = context;
  const [filter, setFilter] = useState<Filter>('all');
  const { data: discussions = [] } = useQuery(discussionsQuery(instanceId, projectId, iid));
  const { data: drafts = [] } = useQuery(draftsQuery(instanceId, projectId, iid));
  const actions = useReviewActions(instanceId, projectId, iid);

  const isEvent = (discussion: Discussion) => discussion.notes.every((note) => note.system);
  const openThreads = discussions.filter(
    (discussion) => !isEvent(discussion) && discussion.resolvable && !discussion.resolved
  );
  const visible = discussions.filter((discussion) => {
    if (filter === 'all') return true;
    if (filter === 'comments') return !isEvent(discussion);
    return openThreads.includes(discussion);
  });
  const repliesTo = (id: string) => drafts.filter((draft) => draft.replyTo === id);
  const standalone = drafts.filter((draft) => !draft.replyTo);

  return (
    <section className='flex min-w-0 flex-col gap-3.5'>
      <div className='flex items-center gap-2'>
        <h2 className='text-base font-semibold'>{copy.activity}</h2>
        <span className='flex-1' />
        <FilterSeg value={filter} openCount={openThreads.length} onChange={setFilter} />
      </div>
      <div className='relative flex flex-col'>
        <span
          aria-hidden
          className='absolute top-[18px] bottom-[60px] left-[12.5px] w-px bg-white/10'
        />
        {visible.map((discussion) =>
          isEvent(discussion) ? (
            <TimelineEvent key={discussion.id} discussion={discussion} />
          ) : (
            <div key={discussion.id} className='relative z-10 my-2 ml-10'>
              <Thread
                discussion={discussion}
                drafts={repliesTo(discussion.id)}
                context={context}
                showCode
              />
            </div>
          )
        )}
        {filter !== 'open' &&
          standalone.map((draft) => (
            <div
              key={draft.id}
              className='relative z-10 my-2 ml-10 overflow-hidden rounded-[14px] shadow-[0_0_0_1px_rgba(242,180,107,0.25)]'
            >
              <DraftView
                draft={draft}
                removing={actions.removeDraft.isPending}
                onRemove={() => actions.removeDraft.mutate(draft.id)}
              />
            </div>
          ))}
        <div className='relative z-10 my-2 ml-10'>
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
        </div>
      </div>
    </section>
  );
}
