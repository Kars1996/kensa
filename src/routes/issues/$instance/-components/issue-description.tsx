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
  value: string;
  instanceId: number;
  /** The issue the description belongs to, so an attached file is attached to it too. */
  issueId: number;
  project: string;
  saving: boolean;
  onSave: (description: string) => void;
};

/**
 * The description. It saves when the box loses focus and with ⌘↵, and Escape puts the old text
 * back. A click on the text starts editing, as the host's own page does.
 */
export function IssueDescription({ value, instanceId, issueId, project, saving, onSave }: Props) {
  const copy = COPY.issues.detail;
  const upload = useIssueUpload(instanceId, issueId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const start = () => {
    setDraft(value);
    setEditing(true);
  };
  const finish = (keep: boolean) => {
    setEditing(false);
    if (keep && draft !== value) onSave(draft);
  };

  return (
    <Card
      variant='plain'
      title={copy.description}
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
            // Moving between the editor and its own toolbar is not leaving it.
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) finish(true);
          }}
        >
          <MarkdownEditor
            value={draft}
            onChange={setDraft}
            instanceId={instanceId}
            projectId={0}
            projectPath={project}
            upload={upload}
            placeholder={copy.addDescription}
            onModEnter={() => finish(true)}
            onEscape={() => finish(false)}
            actions={
              <>
                <Button variant='ghost' size='sm' onClick={() => finish(false)}>
                  {copy.cancel}
                </Button>
                <Button size='sm' disabled={saving || draft === value} onClick={() => finish(true)}>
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
          {copy.noDescription}
        </button>
      )}
    </Card>
  );
}
