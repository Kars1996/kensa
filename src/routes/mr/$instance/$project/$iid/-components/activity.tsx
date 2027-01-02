import { useMemo, useState, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import {
  FaCheck,
  FaChevronDown,
  FaCircle,
  FaCodeBranch,
  FaRegFileAlt,
  FaSortAmountDown,
  FaSortAmountUp,
  FaTimes
} from 'react-icons/fa';

import { PatchView } from '@/components/diff/lazy-patch-view';
import { Private } from '@/components/global/private';
import { Segmented } from '@/components/global/segmented';
import { Button } from '@/components/ui/button';
import { useLsp } from '@/hooks/use-lsp';
import { addedLines, codeAround, miniPatch, windowRows } from '@/lib/diff-context';
import { formatCommentTime, shortenHashes } from '@/lib/format';
import { commands, type Discussion, type DraftNote, type Note } from '@/lib/ipc';
import { noteJudgeTarget } from '@/lib/judge-bus';
import { toUnixSeconds } from '@/lib/people';
import {
  discussionsQuery,
  draftsQuery,
  mergeRequestPatchQuery,
  mergeRequestQuery
} from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY, WORK_COPY } from '@/constants';

import { useCommentDisplay } from '../-lib/use-comment-display';
import { useReviewActions } from '../-lib/use-review-actions';
import { CommentComposer } from './comment-composer';
import { JudgeBatch, toJudgeable } from './judge-batch';
import {
  DraftJudge,
  JudgeControl,
  JudgeDetail,
  JudgeError,
  useIsMine,
  useThreadJudge
} from './judge-thread';
import { NoteView } from './note-view';
import { ThreadStatusMenu } from './thread-status-menu';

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
  const group = `thread-${path}-${newLine}-${wide}`;
  const files = useMemo(() => (path ? [{ name: path }] : []), [path]);
  const lsp = useLsp({
    source: { kind: 'request', instanceId, projectId, projectPath: context.projectPath },
    gitRef: headSha,
    group,
    files
  });
  if (!mini) return null;
  // A comment on a removed line has no line in the head file to widen around.
  const canWiden = newLine !== null;
  return (
    <div className='edge-b'>
      <PatchView
        patch={mini}
        group={group}
        lsp={lsp}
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

export function DraftView({
  draft,
  onRemove,
  removing,
  context
}: {
  draft: DraftNote;
  onRemove: () => void;
  removing: boolean;
  /** With it, a comment on the diff can be judged before it is sent. */
  context?: Context;
}) {
  return (
    <div className='flex items-start gap-2.5 bg-warning/6 px-4 py-3'>
      <span className='mt-0.5 shrink-0 rounded bg-warning/15 px-1.5 py-px text-[10.5px] text-warning'>
        {copy.pending}
      </span>
      <div className='min-w-0 flex-1'>
        <p className='text-[13.5px] leading-5 whitespace-pre-wrap text-foreground-muted'>
          <Private kind='body'>{draft.body}</Private>
        </p>
        {context && draft.position && !draft.replyTo && (
          <div className='mt-2 flex flex-wrap items-center gap-2'>
            <DraftJudge
              draftId={draft.id}
              body={draft.body}
              position={draft.position}
              author={WORK_COPY.judge.you}
              context={context}
            />
          </div>
        )}
      </div>
      <button
        type='button'
        aria-label={copy.deleteDraft}
        data-tip={copy.deleteDraft}
        disabled={removing}
        onClick={onRemove}
        className='grid size-5 place-items-center rounded text-foreground-subtle transition-colors hover:bg-surface-3 hover:text-foreground'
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
  const display = useCommentDisplay();
  // A resolved thread can start as one line. A click on it opens the whole thread.
  const [opened, setOpened] = useState(false);
  const first = discussion.notes[0];
  const isMine = useIsMine(context);
  const judge = useThreadJudge(toJudgeable(discussion), context);
  // A drafted reply from the judge goes in the reply box. It is never sent from here.
  const [seed, setSeed] = useState<{ text: string; nonce: number } | undefined>();
  const judgeable = Boolean(first) && !isMine(first.author);
  const path = pathOf(first?.position);
  const line = lineOf(first?.position);
  // The first comment stays on top. Only the replies change order.
  const [root, ...replies] = discussion.notes;
  const notes = display.repliesLatestFirst ? [root, ...replies.reverse()] : discussion.notes;
  if (discussion.resolved && display.collapseResolved && !opened) {
    return (
      <button
        type='button'
        onClick={() => setOpened(true)}
        className='flex h-9 w-full items-center gap-2 rounded-[10px] bg-control px-3 text-left text-xs text-foreground-muted ring-1 ring-line transition-colors hover:text-foreground'
      >
        <FaCheck size={10} className='shrink-0 text-positive' />
        <span className='min-w-0 flex-1 truncate'>
          <Private kind='name'>{copy.resolvedLine(first?.author.name ?? '')}</Private>
          {path && <span className='font-mono text-foreground-subtle'> · {path}</span>}
        </span>
        <span className='text-foreground-subtle'>{copy.showThread}</span>
      </button>
    );
  }
  return (
    <article
      onMouseEnter={() => noteJudgeTarget(discussion.id)}
      onFocusCapture={() => noteJudgeTarget(discussion.id)}
      className={cn(
        'overflow-hidden rounded-[14px] bg-control ring-1 ring-line',
        discussion.resolved && 'opacity-75'
      )}
    >
      <header className='flex min-h-[38px] flex-wrap items-center gap-x-2 bg-inset px-4 py-1 edge-b'>
        {path ? (
          <>
            <FaRegFileAlt size={11} className='shrink-0 text-foreground-subtle' />
            <span className='min-w-28 flex-1 truncate font-mono text-xs'>
              {line ? path : COPY.fileComments.on(path)}
            </span>
            {line && (
              <span className='shrink-0 text-xs text-foreground-subtle'>
                {copy.lines(line, first?.position?.startLine)}
              </span>
            )}
          </>
        ) : (
          <span className='min-w-0 flex-1 text-xs text-foreground-subtle'>
            {discussion.resolved ? copy.resolvedThread : copy.thread}
          </span>
        )}
        {(judgeable || judge.result) && <JudgeControl judge={judge} />}
        {discussion.status && (
          <ThreadStatusMenu
            status={discussion.status}
            disabled={actions.setStatus.isPending}
            onChange={(status) => actions.setStatus.mutate({ discussionId: discussion.id, status })}
          />
        )}
        {discussion.resolvable && (
          <Button
            variant='ghost'
            size='sm'
            className='h-7'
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
      <JudgeError judge={judge} />
      {judge.open && judge.result && (
        <JudgeDetail
          judge={judge}
          result={judge.result}
          context={context}
          anchor={first ?? null}
          onUseReply={(text) => setSeed({ text, nonce: Date.now() })}
        />
      )}
      {showCode && first?.position && line !== null && (
        <CodeContext position={first.position} context={context} />
      )}
      <div className='divide-y divide-line-subtle'>
        {notes.map((note) => (
          <NoteView key={note.id} note={note} discussionId={discussion.id} context={context} />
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
      <footer className='border-t border-line-subtle p-2.5'>
        <CommentComposer
          reply
          instanceId={context.instanceId}
          projectId={context.projectId}
          iid={context.iid}
          projectPath={context.projectPath}
          pending={actions.comment.isPending || actions.draft.isPending}
          placeholder={copy.replyPlaceholder}
          seed={seed}
          labels={{ draft: copy.addToReview, now: copy.reply }}
          onSubmit={(body, mode) => actions.send(mode, { body, replyTo: discussion.id })}
        />
      </footer>
    </article>
  );
}

/** The icon and colour for a system event, chosen from what GitLab wrote. */
function eventIcon(body: string): { icon: ReactNode; tone: string } {
  const text = body.toLowerCase();
  if (text.includes('approved')) return { icon: <FaCheck size={10} />, tone: 'text-positive' };
  if (text.includes('merged')) return { icon: <FaCodeBranch size={10} />, tone: 'text-merged' };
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
  return shortenHashes(
    body
      .split('\n')[0]
      .replace(/<[^>]*>/g, '')
      .trim()
  );
}

/** One line on the timeline: an icon in a ring, then "Name did something · 2 d". */
function TimelineEvent({ discussion }: { discussion: Discussion }) {
  const { times } = useCommentDisplay();
  const note = discussion.notes[0];
  const { icon, tone } = eventIcon(note.body);
  return (
    <div className='relative flex items-start gap-3.5 py-[7px]'>
      <span
        className={cn(
          'relative z-10 grid size-[26px] shrink-0 place-items-center rounded-full bg-inset shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-white)_10%,transparent),0_0_0_4px_var(--inset)]',
          tone
        )}
      >
        {icon}
      </span>
      <p className='min-w-0 flex-1 pt-1 text-[13.5px] text-foreground-muted'>
        <span className='text-foreground'>
          <Private kind='name'>{note.author.name}</Private>
        </span>{' '}
        {eventText(note.body)}
        <span className='text-foreground-subtle'>
          {' '}
          · {formatCommentTime(toUnixSeconds(note.createdAt), times)}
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
    <Segmented
      value={value}
      onChange={onChange}
      options={options.map((option) => ({
        ...option,
        badge:
          option.value === 'open' && openCount > 0 ? (
            <span className='text-warning tabular-nums'>{openCount}</span>
          ) : undefined
      }))}
    />
  );
}

/** The conversation as a timeline: events as lines, threads as cards, then a box for a new comment. */
export function Activity({ context }: { context: Context }) {
  const { instanceId, projectId, iid } = context;
  const [filter, setFilter] = useState<Filter>('all');
  const { data: discussions = [] } = useQuery(discussionsQuery(instanceId, projectId, iid));
  const { data: drafts = [] } = useQuery(draftsQuery(instanceId, projectId, iid));
  const actions = useReviewActions(instanceId, projectId, iid);
  const display = useCommentDisplay();

  const isEvent = (discussion: Discussion) => discussion.notes.every((note) => note.system);
  const openThreads = discussions.filter(
    (discussion) => !isEvent(discussion) && discussion.resolvable && !discussion.resolved
  );
  const shown = discussions.filter((discussion) => {
    if (isEvent(discussion) && !display.showSystemEvents) return false;
    if (filter === 'all') return true;
    if (filter === 'comments') return !isEvent(discussion);
    return openThreads.includes(discussion);
  });
  // The host lists oldest first. Latest first is the same list the other way round.
  const visible = display.latestFirst ? [...shown].reverse() : shown;
  const repliesTo = (id: string) => drafts.filter((draft) => draft.replyTo === id);
  const standalone = drafts.filter((draft) => !draft.replyTo);
  const composer = (
    <div className='relative z-10 my-2 ml-10'>
      <CommentComposer
        instanceId={instanceId}
        projectId={projectId}
        iid={context.iid}
        projectPath={context.projectPath}
        pending={actions.comment.isPending || actions.draft.isPending}
        onSubmit={(body, mode) => actions.send(mode, { body })}
      />
    </div>
  );
  const empty = visible.length === 0 && standalone.length === 0;

  return (
    <section className='flex min-w-0 flex-col gap-3.5'>
      <div className='flex flex-wrap items-center gap-2'>
        <h2 className='text-base font-semibold'>{copy.activity}</h2>
        <button
          type='button'
          onClick={display.toggleOrder}
          aria-label={copy.orderToggle(display.latestFirst)}
          data-tip={copy.orderToggle(display.latestFirst)}
          className='grid size-7 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-surface-3 hover:text-foreground'
        >
          {display.latestFirst ? <FaSortAmountUp size={12} /> : <FaSortAmountDown size={12} />}
        </button>
        <span className='flex-1' />
        <JudgeBatch context={context} discussions={discussions} />
        <FilterSeg value={filter} openCount={openThreads.length} onChange={setFilter} />
      </div>
      <div className='relative flex flex-col'>
        <span
          aria-hidden
          className='absolute top-[18px] bottom-[60px] left-[12.5px] w-px bg-surface-3'
        />
        {display.latestFirst && composer}
        {empty && (
          <p className='my-2 ml-10 text-[13px] text-foreground-subtle'>{copy.noActivity}</p>
        )}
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
                context={context}
                removing={actions.removeDraft.isPending}
                onRemove={() => actions.removeDraft.mutate(draft.id)}
              />
            </div>
          ))}
        {!display.latestFirst && composer}
      </div>
    </section>
  );
}
