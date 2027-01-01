import { useState } from 'react';

import { FaEllipsisH } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { Kbd } from '@/components/global/kbd';
import { Markdown } from '@/components/global/markdown';
import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import type { IssueComment } from '@/lib/bindings.gen';
import { formatAge } from '@/lib/format';
import { useIssueUpload } from '@/lib/issues-queries/mutations';
import { toUnixSeconds } from '@/lib/people';
import { keysLabel } from '@/lib/shortcuts';

import { COPY } from '@/constants';

export const ageOf = (iso: string) => {
  const seconds = toUnixSeconds(iso);
  return seconds === null ? '' : formatAge(seconds);
};

type Props = {
  comment: IssueComment;
  instanceId: number;
  issueId: number;
  project: string;
  /** Only the author can change or delete a comment, so the menu is only there for the signed-in person. */
  own: boolean;
  saving: boolean;
  onEdit: (body: string) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
};

/** One comment. The author gets a menu on hover with Edit and Delete, and Delete asks first. */
export function CommentCard({
  comment,
  instanceId,
  issueId,
  project,
  own,
  saving,
  onEdit,
  onDelete
}: Props) {
  const copy = COPY.issues.detail;
  const upload = useIssueUpload(instanceId, issueId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [uploading, setUploading] = useState(0);
  const [confirming, setConfirming] = useState(false);

  const save = async () => {
    if (!draft.trim() || draft === comment.body) {
      setEditing(false);
      return;
    }
    try {
      await onEdit(draft);
      setEditing(false);
    } catch {
      // The failure is already shown. The editor stays open with the text, so nothing is lost.
    }
  };

  return (
    <li className='group/comment relative my-1.5 rounded-[14px] bg-white/[0.035] p-4 shadow-[0_0_0_1px_rgba(255,255,255,.08)]'>
      <div className='mb-2 flex items-center gap-2.5'>
        <Avatar
          name={comment.author.name}
          instanceId={instanceId}
          src={comment.author.avatarUrl}
          size={26}
        />
        <span className='text-[13.5px] font-medium'>{comment.author.name}</span>
        <time dateTime={comment.createdAt} className='text-xs text-foreground-subtle tabular-nums'>
          {ageOf(comment.createdAt)}
        </time>
        {comment.edited && <span className='text-xs text-foreground-subtle'>{copy.edited}</span>}
        {own && !editing && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={copy.commentActions}
              className='ml-auto grid size-7 place-items-center rounded-md text-foreground-subtle opacity-0 transition-[opacity,background-color,color] outline-none group-focus-within/comment:opacity-100 group-hover/comment:opacity-100 hover:bg-white/8 hover:text-foreground data-popup-open:opacity-100 motion-reduce:transition-none'
            >
              <FaEllipsisH size={12} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem
                onClick={() => {
                  setDraft(comment.body);
                  setEditing(true);
                }}
              >
                {copy.editComment}
              </DropdownMenuItem>
              <DropdownMenuItem variant='destructive' onClick={() => setConfirming(true)}>
                {copy.deleteComment}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {editing ? (
        <MarkdownEditor
          value={comment.body}
          onChange={setDraft}
          instanceId={instanceId}
          projectId={0}
          projectPath={project}
          upload={upload}
          onModEnter={() => void save()}
          onEscape={() => setEditing(false)}
          onUploading={setUploading}
          actions={
            <>
              <Button variant='ghost' size='sm' onClick={() => setEditing(false)}>
                {copy.cancel}
              </Button>
              <Button
                size='sm'
                disabled={saving || uploading > 0 || !draft.trim()}
                onClick={() => void save()}
              >
                {saving ? copy.saving : copy.saveComment}
                <Kbd tone='inverse' className='ml-1'>
                  {keysLabel('mod+enter')}
                </Kbd>
              </Button>
            </>
          }
        />
      ) : (
        <Markdown
          source={comment.body}
          instanceId={instanceId}
          projectId={0}
          projectPath={project}
        />
      )}
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent showCloseButton={false} className='sm:max-w-sm'>
          <DialogHeader>
            <DialogTitle>{copy.deleteCommentTitle}</DialogTitle>
            <DialogDescription>{copy.deleteCommentBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setConfirming(false)}>
              {copy.cancel}
            </Button>
            <Button
              variant='destructive'
              disabled={saving}
              onClick={() =>
                void onDelete().then(
                  () => setConfirming(false),
                  () => undefined
                )
              }
            >
              {copy.deleteComment}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
