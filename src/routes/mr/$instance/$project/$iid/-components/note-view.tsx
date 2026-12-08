import { useEffect, useRef, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FaRegSmile, FaRegThumbsUp, FaThumbsUp } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { EmojiPicker } from '@/components/global/emoji-picker';
import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Private } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useCommentDisplay } from '@/hooks/use-comment-display';
import { glyphOf } from '@/lib/emoji';
import { formatCommentTime } from '@/lib/format';
import { hostOf } from '@/lib/hosts';
import { commands, describeError, type Note } from '@/lib/ipc';
import { requestJudgeThread } from '@/lib/judge-bus';
import { toUnixSeconds } from '@/lib/people';
import { instancesQuery, mergeRequestQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';
import { cn } from '@/lib/utils';

import { COPY, WORK_COPY } from '@/constants';

import type { Context } from './activity';
import { NoteBody } from './suggestion-card';

const copy = COPY.review;

/** `true` once the element has been on screen, so reactions load only for what is read. */
function useSeen() {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || seen) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setSeen(true);
        observer.disconnect();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen]);
  return { ref, seen };
}

type Props = { note: Note; discussionId: string; context: Context };

/**
 * What the author is in the project: Owner, Maintainer and so on. GitHub says it with the comment.
 * For GitLab one request fetches everyone's role, and every comment on the page shares it.
 */
function useRole({ note, context }: Props) {
  const { data } = useQuery({
    queryKey: ['project-roles', context.instanceId, context.projectId],
    queryFn: () => commands.getProjectRoles(context.instanceId, context.projectId),
    enabled: !note.role,
    staleTime: 60 * 60_000
  });
  return note.role ?? data?.find((entry) => entry.userId === note.author.id)?.role ?? null;
}

function ReactionBar({ note, discussionId, context }: Props) {
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const { instanceId, projectId, iid } = context;
  const { ref, seen } = useSeen();
  const key = ['reactions', instanceId, projectId, iid, note.remoteId ?? String(note.id)] as const;
  const { data: reactions = [] } = useQuery({
    queryKey: key,
    queryFn: () =>
      commands.getReactions(
        instanceId,
        projectId,
        iid,
        note.remoteId ?? String(note.id),
        discussionId
      ),
    enabled: seen,
    staleTime: 30_000
  });
  const toggle = useMutation({
    mutationFn: ({ name, mine }: { name: string; mine: string | null }) =>
      commands.toggleReaction(
        instanceId,
        projectId,
        iid,
        note.remoteId ?? String(note.id),
        discussionId,
        name,
        mine
      ),
    onError: (error) => showError(copy.reactFailed, describeError(error)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key })
  });
  const { data: instances = [] } = useQuery(instancesQuery);
  const host = hostOf(instances.find((instance) => instance.id === instanceId));
  if (host.reactions === 'like') {
    // Azure DevOps has one reaction, so the bar is a thumbs-up with the number of likes.
    const like = reactions.find((reaction) => reaction.name === 'like');
    return (
      <div ref={ref} className='mt-2 flex items-center gap-1.5'>
        <button
          type='button'
          aria-label={copy.like}
          aria-pressed={Boolean(like?.mine)}
          data-tip={copy.like}
          disabled={toggle.isPending}
          onClick={() => toggle.mutate({ name: 'like', mine: like?.mine ?? null })}
          className={cn(
            'inline-flex h-6 items-center gap-1.5 rounded-full px-2 text-xs text-foreground-subtle transition-colors hover:bg-white/8 hover:text-foreground',
            like?.mine &&
              'bg-info/15 text-info ring-1 ring-info/40 hover:bg-info/15 hover:text-info'
          )}
        >
          {like?.mine ? <FaThumbsUp size={11} /> : <FaRegThumbsUp size={11} />}
          {like && <span className='tabular-nums'>{like.count}</span>}
        </button>
      </div>
    );
  }
  return (
    <div ref={ref} className='mt-2 flex flex-wrap items-center gap-1.5'>
      {reactions.map((reaction) => (
        <button
          key={reaction.name}
          type='button'
          onClick={() => toggle.mutate({ name: reaction.name, mine: reaction.mine })}
          className={cn(
            'inline-flex h-6 items-center gap-1.5 rounded-full bg-secondary px-2 text-xs transition-colors hover:bg-[#2d2d2b]',
            reaction.mine && 'bg-info/15 text-info ring-1 ring-info/40'
          )}
        >
          <span>{glyphOf(reaction.name)}</span>
          <span className='tabular-nums'>{reaction.count}</span>
        </button>
      ))}
      <Popover>
        <PopoverTrigger
          aria-label={copy.addReaction}
          data-tip={copy.addReaction}
          className='grid size-6 place-items-center rounded-full text-foreground-subtle transition-colors outline-none hover:bg-white/8 hover:text-foreground'
        >
          <FaRegSmile size={12} />
        </PopoverTrigger>
        <PopoverContent align='start' className='w-[300px] p-0'>
          <EmojiPicker
            github={host.reactions !== 'gitlab'}
            chosen={reactions.filter((reaction) => reaction.mine).map((reaction) => reaction.name)}
            onPick={(name) =>
              toggle.mutate({
                name,
                mine: reactions.find((reaction) => reaction.name === name)?.mine ?? null
              })
            }
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function EditBox({ note, discussionId, context, onClose }: Props & { onClose: () => void }) {
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const [text, setText] = useState(note.body);
  const save = useMutation({
    mutationFn: () =>
      commands.editNote(
        context.instanceId,
        context.projectId,
        context.iid,
        note.remoteId ?? String(note.id),
        discussionId,
        text
      ),
    onError: (error) => showError(copy.editFailed, describeError(error)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.discussions(context.instanceId, context.projectId, context.iid)
      });
      onClose();
    }
  });
  return (
    <div className='mt-2 flex flex-col gap-2'>
      <MarkdownEditor
        value={note.body}
        onChange={setText}
        instanceId={context.instanceId}
        projectId={context.projectId}
        iid={context.iid}
        projectPath={context.projectPath}
      />
      <div className='flex justify-end gap-2'>
        <Button variant='ghost' size='sm' onClick={onClose}>
          {COPY.mr.cancel}
        </Button>
        <Button size='sm' disabled={save.isPending || !text.trim()} onClick={() => save.mutate()}>
          {save.isPending ? COPY.mr.saving : COPY.mr.save}
        </Button>
      </div>
    </div>
  );
}

/**
 * One comment: who wrote it and their role, the text, and the reactions. Right-click for copy,
 * and for edit and delete on your own comments.
 */
export function NoteView({ note, discussionId, context }: Props) {
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const { data: instances = [] } = useQuery(instancesQuery);
  const { data: detail } = useQuery(
    mergeRequestQuery(context.instanceId, context.projectId, context.iid)
  );
  const me = instances.find((instance) => instance.id === context.instanceId)?.username;
  const own = me !== undefined && note.author.username === me;
  const display = useCommentDisplay();
  const role = useRole({ note, discussionId, context });
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const remove = useMutation({
    mutationFn: () =>
      commands.deleteNote(
        context.instanceId,
        context.projectId,
        context.iid,
        note.remoteId ?? String(note.id),
        discussionId
      ),
    onError: (error) => showError(copy.deleteFailed, describeError(error)),
    // The dialog closes and the lists are read again whether the host agreed or not, as a comment
    // that was gone already would otherwise stay on screen with a dialog that cannot finish.
    onSettled: async () => {
      setConfirming(false);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.discussions(context.instanceId, context.projectId, context.iid)
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.mergeRequest(context.instanceId, context.projectId, context.iid)
        })
      ]);
    }
  });

  const link = detail ? `${detail.row.webUrl}#note_${note.remoteId ?? String(note.id)}` : null;

  return (
    <>
      <RowMenu
        items={() => [
          { label: copy.copyText, onSelect: () => void navigator.clipboard.writeText(note.body) },
          {
            label: copy.copyLink,
            hidden: link === null,
            onSelect: () => link && void navigator.clipboard.writeText(link)
          },
          {
            label: WORK_COPY.judge.action,
            hidden: own || !note.position,
            onSelect: () => requestJudgeThread(discussionId)
          },
          'separator',
          { label: copy.edit, hidden: !own, onSelect: () => setEditing(true) },
          {
            label: copy.delete,
            hidden: !own,
            destructive: true,
            onSelect: () => setConfirming(true)
          }
        ]}
      >
        <div className='flex gap-3 px-4 py-3.5'>
          <Avatar
            name={note.author.name}
            instanceId={context.instanceId}
            src={note.author.avatarUrl}
            size={28}
          />
          <div className='min-w-0 flex-1'>
            <div className='flex items-baseline gap-2'>
              <span className='font-semibold'>
                <Private kind='name'>{note.author.name}</Private>
              </span>
              {role && (
                <span className='rounded bg-white/8 px-1.5 py-px text-[10.5px] text-foreground-muted'>
                  {role}
                </span>
              )}
              <span className='text-xs text-foreground-subtle'>
                {formatCommentTime(toUnixSeconds(note.createdAt), display.times)}
              </span>
            </div>
            {editing ? (
              <EditBox
                note={note}
                discussionId={discussionId}
                context={context}
                onClose={() => setEditing(false)}
              />
            ) : (
              <NoteBody
                note={note}
                context={context}
                className='mt-1 text-[14px] leading-[22px] text-[#E4E2DC]'
              />
            )}
            {!editing && !note.system && (
              <ReactionBar note={note} discussionId={discussionId} context={context} />
            )}
          </div>
        </div>
      </RowMenu>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent showCloseButton={false} className='sm:max-w-sm'>
          <DialogHeader>
            <DialogTitle>{copy.deleteTitle}</DialogTitle>
            <DialogDescription>{copy.deleteBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setConfirming(false)}>
              {COPY.mr.cancel}
            </Button>
            <Button
              variant='destructive'
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {copy.delete}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
