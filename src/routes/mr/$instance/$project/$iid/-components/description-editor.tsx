import { useState } from 'react';

import { Markdown } from '@/components/global/markdown';
import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Button } from '@/components/ui/button';

import { COPY } from '@/constants';

type Props = {
  value: string;
  saving: boolean;
  instanceId: number;
  projectId: number;
  projectPath: string;
  onSave: (description: string) => void;
};

/** The description as rendered markdown, with an Edit button for the editor. */
export function DescriptionEditor({
  value,
  saving,
  instanceId,
  projectId,
  projectPath,
  onSave
}: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const copy = COPY.mr;

  if (!editing) {
    return (
      <section>
        <div className='mb-2 flex items-center'>
          <h2 className='flex-1 text-xs font-medium text-foreground-subtle'>{copy.description}</h2>
          <Button
            variant='ghost'
            size='sm'
            onClick={() => {
              setDraft(value);
              setEditing(true);
            }}
          >
            {copy.edit}
          </Button>
        </div>
        {value.trim() ? (
          <Markdown
            source={value}
            instanceId={instanceId}
            projectId={projectId}
            projectPath={projectPath}
          />
        ) : (
          <p className='text-[13.5px] text-foreground-subtle'>{copy.noDescription}</p>
        )}
      </section>
    );
  }

  return (
    <section className='flex flex-col gap-2'>
      <h2 className='text-xs font-medium text-foreground-subtle'>{copy.description}</h2>
      <MarkdownEditor
        value={draft}
        onChange={setDraft}
        instanceId={instanceId}
        projectId={projectId}
        projectPath={projectPath}
        placeholder={copy.descriptionPlaceholder}
      />
      <div className='flex justify-end gap-2'>
        <Button variant='ghost' size='sm' disabled={saving} onClick={() => setEditing(false)}>
          {copy.cancel}
        </Button>
        <Button
          size='sm'
          disabled={saving || draft === value}
          onClick={() => {
            onSave(draft);
            setEditing(false);
          }}
        >
          {saving ? copy.saving : copy.save}
        </Button>
      </div>
    </section>
  );
}
