import { useState } from 'react';

import { FaPlus } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import type { IssueDetail, IssuePatch } from '@/lib/bindings.gen';
import { textParts } from '@/lib/issues-model';

import { COPY } from '@/constants';

import { IssueDescription } from './issue-description';

type Props = {
  detail: IssueDetail;
  saving: boolean;
  onSave: (patch: IssuePatch) => Promise<unknown>;
};

/**
 * The description of an issue and the other long texts its type has. The first one always shows.
 * Another that is empty is a button, so a type with many texts does not fill the page with blanks.
 */
export function IssueTexts({ detail, saving, onSave }: Props) {
  const copy = COPY.issues.detail;
  const { issue } = detail;
  const [added, setAdded] = useState<string | null>(null);
  const parts = textParts(detail, copy.description);
  const filled = parts.filter((part) => part.body.trim());
  const shown = filled.length > 0 ? filled : parts.slice(0, 1);
  const hidden = parts.filter((part) => !shown.includes(part));
  return (
    <>
      {parts
        .filter((part) => shown.includes(part) || part.name === added)
        .map((part) => (
          <IssueDescription
            key={part.name}
            title={part.name}
            value={part.body}
            empty={part.field === null ? copy.noDescription : copy.addText(part.name)}
            startOpen={part.name === added}
            onEmpty={() => setAdded(null)}
            instanceId={issue.instanceId}
            issueId={issue.id}
            project={issue.project}
            saving={saving}
            onSave={(body) =>
              onSave(
                part.field === null
                  ? { description: body }
                  : { texts: [{ field: part.field, body }] }
              )
            }
          />
        ))}
      {hidden.some((part) => part.name !== added) && (
        <div className='-mt-2 flex flex-wrap gap-1'>
          {hidden
            .filter((part) => part.name !== added)
            .map((part) => (
              <Button
                key={part.name}
                variant='ghost'
                size='sm'
                className='text-foreground-subtle'
                onClick={() => setAdded(part.name)}
              >
                <FaPlus size={9} />
                {part.name}
              </Button>
            ))}
        </div>
      )}
    </>
  );
}
