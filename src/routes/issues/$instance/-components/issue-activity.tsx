import { useEffect, useMemo, useRef, useState } from 'react';

import { Avatar } from '@/components/global/avatar';
import { Card } from '@/components/global/card';
import { Kbd } from '@/components/global/kbd';
import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Button } from '@/components/ui/button';
import { useProfile } from '@/hooks/use-profile';
import type { IssueComment, IssueDetail, IssueEvent } from '@/lib/bindings.gen';
import { isMe } from '@/lib/issues-model';
import { useIssueActions, useIssueUpload } from '@/lib/issues-queries/mutations';
import { keysLabel } from '@/lib/shortcuts';

import { COPY } from '@/constants';

import { ageOf, CommentCard } from './issue-comment';

type Entry =
  | { type: 'comment'; at: string; comment: IssueComment }
  | { type: 'event'; at: string; event: IssueEvent };

/** One change as a sentence: who did what, with the values the host gave for that kind of change. */
export function eventText(event: IssueEvent) {
  const lines = COPY.issues.detail.event;
  const who = event.actor.name;
  const change = event.change;
  switch (change.field) {
    case 'state':
      return lines.state(who, change.from, change.to);
    case 'assignee':
      return lines.assignee(who, change.from?.name ?? null, change.to?.name ?? null);
    case 'priority':
      return lines.priority(
        who,
        COPY.issues.priorities[change.from],
        COPY.issues.priorities[change.to]
      );
    case 'title':
      return lines.title(who, change.from, change.to);
    case 'iteration':
      return lines.iteration(who, change.from, change.to);
    case 'labels':
      return lines.labels(who, change.added, change.removed);
  }
}

function EventLine({ event }: { event: IssueEvent }) {
  return (
    <li className='flex items-center gap-2.5 py-1.5 pl-[7px] text-[12.5px] text-foreground-subtle'>
      <span className='size-1.5 shrink-0 rounded-full bg-foreground-subtle/60' />
      <span className='min-w-0 truncate'>{eventText(event)}</span>
      <span aria-hidden>·</span>
      <time dateTime={event.at} className='shrink-0 tabular-nums'>
        {ageOf(event.at)}
      </time>
    </li>
  );
}

function Composer({
  instanceId,
  issueId,
  project,
  pending,
  onSubmit
}: {
  instanceId: number;
  issueId: number;
  project: string;
  pending: boolean;
  onSubmit: (body: string) => Promise<unknown>;
}) {
  const copy = COPY.issues.detail;
  const profile = useProfile();
  const upload = useIssueUpload(instanceId, issueId);
  const [body, setBody] = useState('');
  // A new key empties the editor after a send.
  const [version, setVersion] = useState(0);
  const [uploading, setUploading] = useState(0);
  const blocked = pending || uploading > 0 || !body.trim();
  // What the box holds now, so text typed while a comment goes out is not cleared with it.
  const latest = useRef(body);
  useEffect(() => {
    latest.current = body;
  });
  const send = async () => {
    if (blocked) return;
    try {
      await onSubmit(body);
    } catch {
      // The failure is already shown. The text stays in the box, so nothing is lost.
      return;
    }
    if (latest.current !== body) return;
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
      upload={upload}
      placeholder={copy.commentPlaceholder}
      avatar={
        <Avatar
          name={profile.name || '?'}
          instanceId={profile.instanceId}
          src={profile.avatar}
          size={36}
        />
      }
      onModEnter={() => void send()}
      onUploading={setUploading}
      actions={
        <Button
          variant='secondary'
          size='sm'
          className='h-8'
          disabled={blocked}
          onClick={() => void send()}
        >
          {pending ? copy.commenting : copy.commentSend}
          <Kbd tone='soft' className='ml-1'>
            {keysLabel('mod+enter')}
          </Kbd>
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
  onComment: (body: string) => Promise<unknown>;
}) {
  const copy = COPY.issues.detail;
  const { editComment, deleteComment } = useIssueActions();
  const { issue } = detail;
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
                instanceId={issue.instanceId}
                issueId={issue.id}
                project={issue.project}
                own={isMe(entry.comment.author, detail.me)}
                saving={editComment.isPending || deleteComment.isPending}
                onEdit={(body) =>
                  editComment.mutateAsync({ issue, commentId: entry.comment.id, body })
                }
                onDelete={() => deleteComment.mutateAsync({ issue, commentId: entry.comment.id })}
              />
            ) : (
              <EventLine key={`e-${entry.event.id}`} event={entry.event} />
            )
          )}
        </ol>
      )}
      <Composer
        instanceId={issue.instanceId}
        issueId={issue.id}
        project={issue.project}
        pending={pending}
        onSubmit={onComment}
      />
    </Card>
  );
}
