import { useState } from 'react';

import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Button } from '@/components/ui/button';

import { COPY } from '@/constants';

type Props = {
  instanceId: number;
  projectId: number;
  projectPath: string;
  pending: boolean;
  placeholder?: string;
  /** Show a cancel button. Used by replies, which open and close. */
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
  const copy = COPY.review;
  const send = (mode: 'draft' | 'now') => {
    if (!body.trim()) return;
    onSubmit(body, mode);
    setBody('');
    setVersion((value) => value + 1);
  };
  return (
    <div className='flex flex-col gap-2'>
      <MarkdownEditor
        key={version}
        value=''
        onChange={setBody}
        instanceId={instanceId}
        projectId={projectId}
        projectPath={projectPath}
        placeholder={placeholder ?? copy.placeholder}
        // Enter posts, Shift+Enter starts a new line.
        onSubmit={() => !pending && send('now')}
        actions={
          <>
            {onCancel && (
              <Button variant='ghost' size='sm' onClick={onCancel}>
                {COPY.mr.cancel}
              </Button>
            )}
            <Button
              variant='secondary'
              size='sm'
              disabled={pending || !body.trim()}
              onClick={() => send('draft')}
            >
              {labels?.draft ?? copy.addToReview}
            </Button>
            <Button size='sm' disabled={pending || !body.trim()} onClick={() => send('now')}>
              {labels?.now ?? copy.commentNow}
            </Button>
          </>
        }
      />
    </div>
  );
}
