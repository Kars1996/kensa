import { useState } from 'react';

import { Avatar } from '@/components/global/avatar';
import { Card } from '@/components/global/card';
import { Markdown } from '@/components/global/markdown';
import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Private } from '@/components/global/private';
import { Button } from '@/components/ui/button';
import { formatAge } from '@/lib/format';
import type { Person } from '@/lib/ipc';

import { COPY } from '@/constants';

type Props = {
  value: string;
  saving: boolean;
  instanceId: number;
  projectId: number;
  iid: number;
  projectPath: string;
  author: Person;
  /** When it was opened, as an ISO date. */
  createdAt: string;
  commitCount: number | undefined;
  labels: string[];
  onSave: (description: string) => Promise<unknown>;
};

/** The description card: who opened it and when, its labels, then the text with an Edit button. */
export function DescriptionEditor({
  value,
  saving,
  instanceId,
  projectId,
  iid,
  projectPath,
  author,
  createdAt,
  commitCount,
  labels,
  onSave
}: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [uploading, setUploading] = useState(0);
  const copy = COPY.mr;
  const opened = createdAt ? formatAge(Math.floor(Date.parse(createdAt) / 1000)) : '';

  return (
    <Card
      variant='plain'
      title={copy.description}
      action={
        !editing && (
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
        )
      }
    >
      <div className='flex flex-wrap items-center gap-x-2.5 gap-y-1.5'>
        <Avatar name={author.name} instanceId={instanceId} src={author.avatarUrl} size={26} />
        <span className='font-medium whitespace-nowrap'>
          <Private kind='name'>{author.name}</Private>
        </span>
        <span className='text-xs whitespace-nowrap text-foreground-muted'>
          {copy.openedAgo(opened, commitCount)}
        </span>
        <span className='flex-1' />
        {labels.map((label) => (
          <span
            key={label}
            className='inline-flex h-[22px] items-center rounded-[7px] bg-white/6 px-2 text-xs text-foreground-muted'
          >
            {label}
          </span>
        ))}
      </div>
      <div className='mt-3'>
        {editing ? (
          <div className='flex flex-col gap-2'>
            <MarkdownEditor
              value={draft}
              onChange={setDraft}
              instanceId={instanceId}
              projectId={projectId}
              iid={iid}
              projectPath={projectPath}
              placeholder={copy.descriptionPlaceholder}
              onUploading={setUploading}
              actions={
                <>
                  <Button
                    variant='ghost'
                    size='sm'
                    disabled={saving}
                    onClick={() => setEditing(false)}
                  >
                    {copy.cancel}
                  </Button>
                  <Button
                    size='sm'
                    disabled={saving || uploading > 0 || draft === value}
                    onClick={() => {
                      setEditing(false);
                      // A refused save opens the editor again with the text.
                      onSave(draft).catch(() => setEditing(true));
                    }}
                  >
                    {saving ? copy.saving : copy.save}
                  </Button>
                </>
              }
            />
          </div>
        ) : value.trim() ? (
          <Markdown
            source={value}
            instanceId={instanceId}
            projectId={projectId}
            projectPath={projectPath}
          />
        ) : (
          <p className='text-[13.5px] text-foreground-subtle'>{copy.noDescription}</p>
        )}
      </div>
    </Card>
  );
}
