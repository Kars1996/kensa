import { useMemo, useState } from 'react';

import { Avatar } from '@/components/global/avatar';
import { Card } from '@/components/global/card';
import { Markdown } from '@/components/global/markdown';
import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Button } from '@/components/ui/button';
import { useProfile } from '@/hooks/use-profile';
import type { IssueComment, IssueDetail, IssueEvent } from '@/lib/bindings.gen';
import { formatAge } from '@/lib/format';
import { ageSeconds } from '@/lib/issues-model';
import { keysLabel } from '@/lib/shortcuts';

import { COPY } from '@/constants';

type Entry =
  | { type: 'comment'; at: string; comment: IssueComment }
  | { type: 'event'; at: string; event: IssueEvent };

const age = (iso: string) => {
  const seconds = ageSeconds(iso);
  return seconds === null ? '' : formatAge(seconds);
};

/** One change as a quiet line: who did what, and how long ago. */
function eventText(event: IssueEvent) {
  const lines = COPY.issues.detail.event;
  const write = event.field in lines ? lines[event.field as keyof typeof lines] : lines.other;
  return write(event.actor.name, event.from, event.to);
}

function EventLine({ event }: { event: IssueEvent }) {
  return (
    <li className='flex items-center gap-2.5 py-1.5 pl-[7px] text-[12.5px] text-foreground-subtle'>
      <span className='size-1.5 shrink-0 rounded-full bg-foreground-subtle/60' />
      <span className='min-w-0 truncate'>{eventText(event)}</span>
      <span aria-hidden>·</span>
      <time dateTime={event.at} className='shrink-0 tabular-nums'>
        {age(event.at)}
      </time>
    </li>
  );
}

function CommentCard({
  comment,
  instanceId,
  project
}: {
  comment: IssueComment;
  instanceId: number;
  project: string;
}) {
  return (
    <li className='my-1.5 rounded-[14px] bg-white/[0.035] p-4 shadow-[0_0_0_1px_rgba(255,255,255,.08)]'>
      <div className='mb-2 flex items-center gap-2.5'>
        <Avatar
          name={comment.author.name}
          instanceId={instanceId}
          src={comment.author.avatarUrl}
          size={26}
        />
        <span className='text-[13.5px] font-medium'>{comment.author.name}</span>
        <time dateTime={comment.createdAt} className='text-xs text-foreground-subtle tabular-nums'>
          {age(comment.createdAt)}
        </time>
        {comment.edited && (
          <span className='text-xs text-foreground-subtle'>{COPY.issues.detail.edited}</span>
        )}
      </div>
      <Markdown source={comment.body} instanceId={instanceId} projectId={0} projectPath={project} />
    </li>
  );
}

function Composer({
  instanceId,
  project,
  pending,
  onSubmit
}: {
  instanceId: number;
  project: string;
  pending: boolean;
  onSubmit: (body: string) => void;
}) {
  const copy = COPY.issues.detail;
  const profile = useProfile();
  const [body, setBody] = useState('');
  // A new key empties the editor after a send.
  const [version, setVersion] = useState(0);
  const send = () => {
    if (!body.trim() || pending) return;
    onSubmit(body);
    setBody('');
    setVersion((value) => value + 1);
  };
  return (
    <MarkdownEditor
      key={version}
      variant='composer'
      value=''
      onChange={setBody}
      instanceId={instanceId}
      projectId={0}
      projectPath={project}
      placeholder={copy.commentPlaceholder}
      avatar={
        <Avatar
          name={profile.name || '?'}
          instanceId={profile.instanceId}
          src={profile.avatar}
          size={36}
        />
      }
      onModEnter={send}
      actions={
        <Button
          variant='secondary'
          size='sm'
          className='h-8'
          disabled={pending || !body.trim()}
          onClick={send}
        >
          {pending ? copy.commenting : copy.commentSend}
          <kbd className='ml-1 rounded bg-white/8 px-1 font-sans text-[11px] text-foreground-muted'>
            {keysLabel('mod+enter')}
          </kbd>
        </Button>
      }
    />
  );
}

/** Comments and changes in the order they happened, then the box to write the next comment. */
export function IssueActivity({
  detail,
  pending,
  onComment
}: {
  detail: IssueDetail;
  pending: boolean;
  onComment: (body: string) => void;
}) {
  const copy = COPY.issues.detail;
  const entries = useMemo<Entry[]>(
    () =>
      [
        ...detail.comments.map((comment): Entry => ({
          type: 'comment',
          at: comment.createdAt,
          comment
        })),
        ...detail.events.map((event): Entry => ({ type: 'event', at: event.at, event }))
      ].sort((a, b) => a.at.localeCompare(b.at)),
    [detail.comments, detail.events]
  );
  return (
    <Card variant='plain' title={copy.activity}>
      {entries.length === 0 ? (
        <p className='pb-3 text-[13px] text-foreground-subtle'>{copy.noActivity}</p>
      ) : (
        <ol className='mb-3 flex flex-col'>
          {entries.map((entry) =>
            entry.type === 'comment' ? (
              <CommentCard
                key={`c-${entry.comment.id}`}
                comment={entry.comment}
                instanceId={detail.issue.instanceId}
                project={detail.issue.project}
              />
            ) : (
              <EventLine key={`e-${entry.event.id}`} event={entry.event} />
            )
          )}
        </ol>
      )}
      <Composer
        instanceId={detail.issue.instanceId}
        project={detail.issue.project}
        pending={pending}
        onSubmit={onComment}
      />
    </Card>
  );
}
