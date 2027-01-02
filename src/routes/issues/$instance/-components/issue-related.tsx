import { useState } from 'react';

import { FaPlus, FaTimes } from 'react-icons/fa';

import { Card } from '@/components/global/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SelectField } from '@/components/ui/select';
import type { Issue, IssueLinkKind, IssuePatch, RelatedIssue } from '@/lib/bindings.gen';

import { COPY } from '@/constants';

import { ParentPicker } from './issue-estimate-parent';
import { IssueLinkRow } from './issue-links';

const copy = COPY.issues.detail;

const KINDS = (Object.keys(copy.linkKinds) as IssueLinkKind[]).map((kind) => ({
  value: kind,
  label: copy.linkKinds[kind]
}));

type Props = {
  issue: Issue;
  related: RelatedIssue[];
  onPatch: (patch: IssuePatch) => void;
};

/** Links to other issues that are not its parent or under it, such as what has to be done first. */
export function RelatedIssues({ issue, related, onPatch }: Props) {
  const [picking, setPicking] = useState(false);
  const [kind, setKind] = useState<IssueLinkKind>('related');
  return (
    <Card
      title={copy.related}
      meta={related.length > 0 ? String(related.length) : undefined}
      bodyClassName='p-1.5'
      action={
        <Popover open={picking} onOpenChange={setPicking}>
          <PopoverTrigger
            aria-label={copy.linkIssue}
            data-tip={copy.linkIssue}
            className='grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-white/8 hover:text-foreground'
          >
            <FaPlus size={10} />
          </PopoverTrigger>
          <PopoverContent align='end' className='w-[380px] gap-0 p-0'>
            <div className='p-1.5 pb-0'>
              <SelectField
                aria-label={copy.linkKind}
                value={kind}
                onValueChange={setKind}
                options={KINDS}
                size='sm'
              />
            </div>
            <ParentPicker
              instanceId={issue.instanceId}
              excludeId={issue.id}
              onChoose={(chosen) => {
                setPicking(false);
                if (chosen) onPatch({ link: { kind, id: chosen.id } });
              }}
            />
          </PopoverContent>
        </Popover>
      }
    >
      {related.length === 0 ? (
        <p className='px-2.5 py-2 text-[13px] text-foreground-subtle'>{copy.noRelated}</p>
      ) : (
        <ul>
          {related.map((link) => (
            <li
              key={`${link.kind}:${link.issue.id}`}
              className='group/item flex items-center rounded-lg transition-colors hover:bg-white/5'
            >
              <IssueLinkRow
                issue={link.issue}
                meta={copy.linkKinds[link.kind]}
                className='min-w-0 flex-1 hover:bg-transparent'
              />
              <button
                type='button'
                aria-label={copy.unlinkIssue}
                data-tip={copy.unlinkIssue}
                onClick={() => onPatch({ unlink: { kind: link.kind, id: link.issue.id } })}
                className='mr-1 grid size-6 shrink-0 place-items-center rounded-md text-foreground-subtle opacity-0 transition-opacity outline-none group-hover/item:opacity-100 hover:bg-white/8 hover:text-foreground focus-visible:opacity-100'
              >
                <FaTimes size={10} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
