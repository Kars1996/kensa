import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { FaPlus, FaTimes } from 'react-icons/fa';

import { Card } from '@/components/global/card';
import { WorkItemPicker } from '@/components/global/work-item-picker';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Issue } from '@/lib/bindings.gen';
import { hostOf } from '@/lib/hosts';
import { useIssueFixtures } from '@/lib/issues-queries/core';
import {
  useRequestIssues,
  useRequestLinks,
  useRequestSuggestions
} from '@/lib/issues-queries/requests';
import { instancesQuery } from '@/lib/queries';
import { PersonAvatar } from '@/routes/issues/-components/issue-chips';
import { PriorityIcon, StatusIcon } from '@/routes/issues/-components/issue-icons';

import { COPY } from '@/constants';

type Ids = { instanceId: number; projectId: number; iid: number };

const copy = COPY.issues.links;

/** Whether the host of a request has work items to link. Sample mode turns it on for any host. */
export function useWorkItemsAvailable(instanceId: number) {
  const fixtures = useIssueFixtures();
  const { data: instances = [] } = useQuery(instancesQuery);
  return fixtures || hostOf(instances.find((item) => item.id === instanceId)).issues;
}

function AddButton({
  instanceId,
  linked,
  onPick,
  label
}: {
  instanceId: number;
  linked: number[];
  onPick: (issue: Issue) => void;
  label?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {label ? (
        <PopoverTrigger render={<Button variant='secondary' size='sm' />}>
          <FaPlus size={10} />
          {copy.add}
        </PopoverTrigger>
      ) : (
        <PopoverTrigger
          aria-label={copy.add}
          data-tip={copy.add}
          className='grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-surface-3 hover:text-foreground'
        >
          <FaPlus size={10} />
        </PopoverTrigger>
      )}
      <PopoverContent align='end' className='w-[380px] gap-0 p-0'>
        <WorkItemPicker
          instanceId={instanceId}
          linked={linked}
          onPick={(issue) => {
            setOpen(false);
            onPick(issue);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function ItemRow({ issue, onUnlink }: { issue: Issue; onUnlink: () => void }) {
  const navigate = useNavigate();
  return (
    <li className='group/item flex items-center rounded-lg transition-colors hover:bg-surface-1'>
      <button
        type='button'
        aria-label={copy.open(issue.key)}
        onClick={() =>
          void navigate({
            to: '/issues/$instance/$id',
            params: { instance: String(issue.instanceId), id: String(issue.id) }
          })
        }
        className='flex h-9 min-w-0 flex-1 items-center gap-2.5 px-2.5 text-left text-[13px]'
      >
        <PriorityIcon priority={issue.priority} />
        <span className='shrink-0 font-mono text-xs text-foreground-subtle'>{issue.key}</span>
        <StatusIcon category={issue.category} />
        <span className='min-w-0 flex-1 truncate'>{issue.title}</span>
        <PersonAvatar person={issue.assignee} instanceId={issue.instanceId} size={18} />
      </button>
      <button
        type='button'
        aria-label={copy.unlink(issue.key)}
        data-tip={copy.unlink(issue.key)}
        onClick={onUnlink}
        className='mr-1 grid size-6 shrink-0 place-items-center rounded-md text-foreground-subtle opacity-0 transition-opacity outline-none group-hover/item:opacity-100 hover:bg-surface-3 hover:text-foreground focus-visible:opacity-100'
      >
        <FaTimes size={10} />
      </button>
    </li>
  );
}

/** The work items linked to a request, with a picker to add more and one-click suggestions. */
export function WorkItemsPanel({ instanceId, projectId, iid }: Ids) {
  const {
    data: items = [],
    isPending,
    isError
  } = useRequestIssues(instanceId, projectId, iid, true);
  const { data: suggestions = [] } = useRequestSuggestions(instanceId, projectId, iid, true);
  const { link, unlink } = useRequestLinks();
  const ids = { instanceId, projectId, iid };
  const linked = items.map((issue) => issue.id);
  const add = (issue: Issue) => link.mutate({ ...ids, issueId: issue.id, issue });
  return (
    <Card
      title={copy.title}
      meta={items.length > 0 ? String(items.length) : undefined}
      bodyClassName='p-1.5'
      action={
        items.length > 0 ? (
          <AddButton instanceId={instanceId} linked={linked} onPick={add} />
        ) : undefined
      }
    >
      {items.length > 0 ? (
        <ul>
          {items.map((issue) => (
            <ItemRow
              key={issue.id}
              issue={issue}
              onUnlink={() => unlink.mutate({ ...ids, issueId: issue.id, issue })}
            />
          ))}
        </ul>
      ) : (
        <div className='flex items-center gap-3 px-2.5 py-2'>
          <span className='flex-1 text-[13px] text-foreground-subtle'>
            {isPending ? copy.loading : isError ? copy.loadFailed : copy.none}
          </span>
          {!isPending && <AddButton label instanceId={instanceId} linked={linked} onPick={add} />}
        </div>
      )}
      {suggestions.length > 0 && (
        <div className='mt-1 flex flex-col gap-1.5 px-2.5 pt-2 pb-1.5 edge-t'>
          <h3 className='text-xs font-medium text-foreground-subtle'>{copy.suggested}</h3>
          <ul className='flex flex-wrap gap-1.5'>
            {suggestions.map((issue) => (
              <li key={issue.id} className='min-w-0'>
                <button
                  type='button'
                  aria-label={copy.linkSuggestion(issue.key)}
                  data-tip={copy.linkSuggestion(issue.key)}
                  onClick={() => add(issue)}
                  className='inline-flex h-6 max-w-full items-center gap-1.5 rounded-full bg-surface-2 pr-2.5 pl-2 text-[12px] text-foreground-muted transition-colors hover:bg-surface-3 hover:text-foreground'
                >
                  <FaPlus size={8} className='shrink-0 text-foreground-subtle' />
                  <span className='shrink-0 font-mono'>{issue.key}</span>
                  <span className='truncate'>{issue.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
