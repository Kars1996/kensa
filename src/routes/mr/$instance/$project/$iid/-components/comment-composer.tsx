import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaArrowUp, FaExchangeAlt } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Button } from '@/components/ui/button';
import { useProfile } from '@/hooks/use-profile';
import { hostOf } from '@/lib/hosts';
import { instancesQuery } from '@/lib/queries';

import { COPY } from '@/constants';

type Props = {
  instanceId: number;
  projectId: number;
  iid: number;
  projectPath: string;
  pending: boolean;
  placeholder?: string;
  /** A reply in a thread: one line and a send arrow. */
  reply?: boolean;
  /** Closes the box. Escape does it too. */
  onCancel?: () => void;
  /** The line a diff comment is on, so the box can offer to suggest a change to it. */
  lineText?: string | null;
  /** `draft` joins the pending review. `now` posts at once. */
  onSubmit: (body: string, mode: 'draft' | 'now') => void;
  /** Texts for the two buttons. */
  labels?: { draft: string; now: string };
  /** Put text in the box, such as a drafted reply. A new `nonce` puts it in again. */
  seed?: { text: string; nonce: number };
};

/** Write a comment, then add it to the review or post it now. */
export function CommentComposer({
  instanceId,
  projectId,
  iid,
  projectPath,
  pending,
  placeholder,
  reply = false,
  onCancel,
  lineText,
  onSubmit,
  labels,
  seed
}: Props) {
  const [body, setBody] = useState('');
  // A new key empties the editor after a send.
  const [version, setVersion] = useState(0);
  // A new seed starts the editor again with its text. It is adjusted while rendering, so no effect runs.
  const [seen, setSeen] = useState(seed?.nonce ?? 0);
  const [initial, setInitial] = useState('');
  if (seed && seed.nonce !== seen) {
    setSeen(seed.nonce);
    setInitial(seed.text);
    setBody(seed.text);
    setVersion((value) => value + 1);
  }
  const profile = useProfile();
  const { data: instances = [] } = useQuery(instancesQuery);
  // GitHub has no pending review in the API Kensa uses, so there is only Comment now.
  const host = hostOf(instances.find((item) => item.id === instanceId));
  const copy = COPY.review;
  const send = (mode: 'draft' | 'now') => {
    if (!body.trim()) return;
    onSubmit(body, mode);
    setBody('');
    setInitial('');
    setVersion((value) => value + 1);
  };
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
      value={initial}
      onChange={setBody}
      instanceId={instanceId}
      projectId={projectId}
      iid={iid}
      projectPath={projectPath}
      placeholder={placeholder ?? (reply ? copy.replyPlaceholder : copy.placeholder)}
      // Enter posts, Shift+Enter starts a new line, Escape closes a reply.
      onSubmit={() => !pending && send('now')}
      onEscape={onCancel}
      tools={
        lineText == null || !host.suggestions
          ? undefined
          : (insert) => (
              <button
                type='button'
                aria-label={copy.suggestion.tool}
                data-tip={copy.suggestion.tool}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insert(`\`\`\`suggestion\n${lineText}\n\`\`\``)}
                className='grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/8 hover:text-foreground'
              >
                <FaExchangeAlt size={13} />
              </button>
            )
      }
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
            {onCancel && (
              <Button
                variant='ghost'
                size='sm'
                className='h-8 text-foreground-muted'
                onClick={onCancel}
              >
                {COPY.mr.cancel}
              </Button>
            )}
            {host.draftNotes && (
              <Button
                variant='ghost'
                size='sm'
                className='h-8 text-foreground-muted'
                disabled={pending || !body.trim()}
                onClick={() => send('draft')}
              >
                {labels?.draft ?? copy.addToReview}
              </Button>
            )}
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
