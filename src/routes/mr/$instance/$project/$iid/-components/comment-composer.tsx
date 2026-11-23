import { useState } from 'react';

import { FaArrowUp } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Button } from '@/components/ui/button';
import { useProfile } from '@/hooks/use-profile';

import { COPY } from '@/constants';

type Props = {
  instanceId: number;
  projectId: number;
  projectPath: string;
  pending: boolean;
  placeholder?: string;
  /** Marks a reply: one line, a send arrow, and Escape closes it. */
  onCancel?: () => void;
  /** `draft` joins the pending review. `now` posts at once. */
  onSubmit: (body: string, mode: 'draft' | 'now') => void;
  /** Texts for the two buttons. */
  labels?: { draft: string; now: string };
};

/** Write a comment, then add it to the review or post it now. */
export function CommentComposer({
  instanceId,
  projectId,
  projectPath,
  pending,
  placeholder,
  onCancel,
  onSubmit,
  labels
}: Props) {
  const [body, setBody] = useState('');
  // A new key empties the editor after a send.
  const [version, setVersion] = useState(0);
  const profile = useProfile();
  const copy = COPY.review;
  const send = (mode: 'draft' | 'now') => {
    if (!body.trim()) return;
    onSubmit(body, mode);
    setBody('');
    setVersion((value) => value + 1);
  };
  const reply = onCancel !== undefined;
  return (
    <MarkdownEditor
      key={version}
      variant={reply ? 'reply' : 'composer'}
      avatar={
        <Avatar
          name={profile.name || '?'}
          instanceId={profile.instanceId}
          src={profile.avatar}
          size={reply ? 28 : 36}
        />
      }
      value=''
      onChange={setBody}
      instanceId={instanceId}
      projectId={projectId}
      projectPath={projectPath}
      placeholder={placeholder ?? (reply ? copy.replyPlaceholder : copy.placeholder)}
      // Enter posts, Shift+Enter starts a new line, Escape closes a reply.
      onSubmit={() => !pending && send('now')}
      onEscape={onCancel}
      actions={
        reply ? (
          <button
            type='button'
            aria-label={labels?.now ?? copy.reply}
            data-tip={labels?.now ?? copy.reply}
            disabled={pending || !body.trim()}
            onClick={() => send('now')}
            className='grid size-9 place-items-center rounded-xl bg-white/8 text-foreground transition-colors hover:bg-white/14 disabled:opacity-40'
          >
            <FaArrowUp size={13} />
          </button>
        ) : (
          <>
            <Button
              variant='ghost'
              size='sm'
              className='h-8 text-foreground-muted'
              disabled={pending || !body.trim()}
              onClick={() => send('draft')}
            >
              {labels?.draft ?? copy.addToReview}
            </Button>
            <Button
              variant='secondary'
              size='sm'
              className='h-8'
              disabled={pending || !body.trim()}
              onClick={() => send('now')}
            >
              {labels?.now ?? copy.commentNow}
              <kbd className='ml-1 rounded bg-white/8 px-1 font-sans text-[11px] text-foreground-muted'>
                ↵
              </kbd>
            </Button>
          </>
        )
      }
    />
  );
}
