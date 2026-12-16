import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaPlus, FaTimes } from 'react-icons/fa';

import { WorkItemPicker } from '@/components/global/work-item-picker';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useIssueFixtures } from '@/lib/issues-queries/core';
import { issueDetailQuery } from '@/lib/issues-queries/detail';
import { cn } from '@/lib/utils';
import { branchWorkItemIds } from '@/lib/work-items';

import { COPY } from '@/constants';

import { useRepoWorkItems } from '../-lib/use-repo-work-items';
import { StatusIcon } from '../../../issues/-components/issue-icons';

const copy = COPY.localRepo.commit.workItems;

/** A chosen work item. Its title is read once, so the chip says more than a number. */
function Chip({
  instanceId,
  id,
  onRemove
}: {
  instanceId: number;
  id: number;
  onRemove: () => void;
}) {
  const fixtures = useIssueFixtures();
  const { data } = useQuery(issueDetailQuery(fixtures, instanceId, id));
  const issue = data?.issue;
  return (
    <span className='inline-flex h-6 max-w-full items-center gap-1.5 rounded-md bg-secondary pr-1 pl-2 text-xs'>
      {issue && <StatusIcon category={issue.category} size={11} />}
      <span className='font-mono text-foreground-muted'>#{id}</span>
      {issue && <span className='max-w-[180px] truncate'>{issue.title}</span>}
      <button
        type='button'
        aria-label={copy.remove(id)}
        onClick={onRemove}
        className='grid size-4 place-items-center rounded text-foreground-subtle hover:text-foreground'
      >
        <FaTimes size={9} />
      </button>
    </span>
  );
}

/** A work item the branch name points at, offered with one click when it is a real one. */
function Suggestion({
  instanceId,
  id,
  onAdd
}: {
  instanceId: number;
  id: number;
  onAdd: () => void;
}) {
  const fixtures = useIssueFixtures();
  const { data } = useQuery({ ...issueDetailQuery(fixtures, instanceId, id), retry: false });
  // A number in a branch name is often not a work item, so nothing shows until it is found.
  if (!data) return null;
  return (
    <button
      type='button'
      onClick={onAdd}
      data-tip={copy.fromBranch}
      className='inline-flex h-6 max-w-full items-center gap-1.5 rounded-md border border-dashed border-line-strong px-2 text-xs text-foreground-muted transition-colors hover:border-white/30 hover:text-foreground'
    >
      <FaPlus size={8} />
      <span className='font-mono'>#{id}</span>
      <span className='max-w-[160px] truncate'>{data.issue.title}</span>
    </button>
  );
}

function Picker({
  instanceId,
  chosen,
  onAdd
}: {
  instanceId: number;
  chosen: number[];
  onAdd: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={copy.add}
        data-tip={copy.add}
        className='grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-surface-3 hover:text-foreground'
      >
        <FaPlus size={10} />
      </PopoverTrigger>
      <PopoverContent align='end' side='top' className='w-96 gap-0 p-0'>
        <WorkItemPicker
          instanceId={instanceId}
          linked={chosen}
          onPick={(issue) => {
            setOpen(false);
            onAdd(issue.id);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/**
 * Link a commit to Azure DevOps work items. The chosen ones go into the commit message as
 * `#id`, which Azure reads when the commit is pushed. A number in the branch name is offered as a
 * one-click suggestion. It only shows for a repo whose `origin` is a connected Azure organisation.
 */
export function WorkItemLinks({
  repoId,
  branch,
  chosen,
  onChange
}: {
  repoId: number;
  branch: string | undefined;
  chosen: number[];
  onChange: (ids: number[]) => void;
}) {
  const target = useRepoWorkItems(repoId);
  if (!target) return null;
  const instanceId = target.instanceId;
  const suggested = branchWorkItemIds(branch)
    .filter((id) => !chosen.includes(id))
    .slice(0, 2);
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5')}>
      <span className='text-xs text-foreground-subtle'>{copy.label}</span>
      {chosen.map((id) => (
        <Chip
          key={id}
          instanceId={instanceId}
          id={id}
          onRemove={() => onChange(chosen.filter((item) => item !== id))}
        />
      ))}
      {suggested.map((id) => (
        <Suggestion
          key={id}
          instanceId={instanceId}
          id={id}
          onAdd={() => onChange([...chosen, id])}
        />
      ))}
      <span className='flex-1' />
      <Picker instanceId={instanceId} chosen={chosen} onAdd={(id) => onChange([...chosen, id])} />
    </div>
  );
}
