import { useState } from 'react';

import { Card } from '@/components/global/card';
import { Kbd } from '@/components/global/kbd';
import { Markdown } from '@/components/global/markdown';
import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Button } from '@/components/ui/button';
import { useIssueUpload } from '@/lib/issues-queries/mutations';
import { keysLabel } from '@/lib/shortcuts';

import { COPY } from '@/constants';

type Props = {
  title: string;
  value: string;
  /** Said in place of an empty text. */
  empty: string;
  /** Start with the editor open, for a text that is being added. */
  startOpen?: boolean;
  /** The editor closed with nothing in it. */
  onEmpty?: () => void;
  instanceId: number;
  /** The issue the description belongs to, so an attached file is attached to it too. */
  issueId: number;
  project: string;
  saving: boolean;
  onSave: (description: string) => Promise<unknown>;
};

/**
 * The description or another long text. It saves when the box loses focus and with ⌘↵, and Escape
 * puts the old text back. A click on the text starts editing, as the host's own page does.
 */
export function IssueDescription({
  title,
  value,
  empty,
  startOpen = false,
  onEmpty,
  instanceId,
  issueId,
  project,
  saving,
  onSave
}: Props) {
  const copy = COPY.issues.detail;
  const upload = useIssueUpload(instanceId, issueId);
  const [editing, setEditing] = useState(startOpen);
  const [draft, setDraft] = useState(value);
  const [uploading, setUploading] = useState(0);

  const start = () => {
    setDraft(value);
    setEditing(true);
  };
  const finish = (keep: boolean) => {
    setEditing(false);
    if (!(keep ? draft : value).trim()) onEmpty?.();
    // A refused save opens the editor again with the text.
    if (keep && draft !== value) onSave(draft).catch(() => setEditing(true));
  };

  return (
    <Card
      variant='plain'
      title={title}
      action={
        !editing && (
          <Button variant='ghost' size='sm' onClick={start}>
            {copy.edit}
          </Button>
        )
      }
    >
      {editing ? (
        <div
          onBlur={(event) => {
            // Moving between the editor and its own toolbar is not leaving it. Nor is a file dialog
            // or another window: the element then stays the active one of the page.
            const box = event.currentTarget;
            const stays =
              box.contains(event.relatedTarget as Node | null) ||
              box.contains(document.activeElement);
            if (!stays && uploading === 0) finish(true);
          }}
        >
          <MarkdownEditor
            value={draft}
            onChange={setDraft}
            instanceId={instanceId}
            projectId={0}
            projectPath={project}
            upload={upload}
            placeholder={title}
            onModEnter={() => finish(true)}
            onEscape={() => finish(false)}
            onUploading={setUploading}
            actions={
              <>
                <Button variant='ghost' size='sm' onClick={() => finish(false)}>
                  {copy.cancel}
                </Button>
                <Button
                  size='sm'
                  disabled={saving || uploading > 0 || draft === value}
                  onClick={() => finish(true)}
                >
                  {copy.save}
                  <Kbd tone='inverse' className='ml-1'>
                    {keysLabel('mod+enter')}
                  </Kbd>
                </Button>
              </>
            }
          />
        </div>
      ) : value.trim() ? (
        <div
          onClick={(event) => {
            if (!(event.target as HTMLElement).closest('a,button,img,video')) start();
          }}
          className='rounded-lg'
        >
          <Markdown source={value} instanceId={instanceId} projectId={0} projectPath={project} />
        </div>
      ) : (
        <button
          type='button'
          onClick={start}
          className='text-left text-[13.5px] text-foreground-subtle transition-colors hover:text-foreground-muted'
        >
          {empty}
        </button>
      )}
    </Card>
  );
}
