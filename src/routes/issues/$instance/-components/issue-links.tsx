import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FaCodeBranch, FaPlus, FaTimes } from 'react-icons/fa';
import { FaCodeCommit } from 'react-icons/fa6';

import { Card } from '@/components/global/card';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Issue, LinkedCommit, LinkedRequest, MergeRequestRow } from '@/lib/bindings.gen';
import { hostOf } from '@/lib/hosts';
import { useIssueFixtures, useIssueInstances, useRequestLinks } from '@/lib/issues-queries';
import { inboxQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { PersonAvatar } from '../../-components/issue-chips';
import { StatusIcon } from '../../-components/issue-icons';

const ROW =
  'flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[13.5px] transition-colors hover:bg-white/5';

/** The issues under this one, with how many are done. Each opens its own page. */
export function SubIssues({ children: issues }: { children: Issue[] }) {
  const copy = COPY.issues.detail;
  const navigate = useNavigate();
  if (issues.length === 0) return null;
  const done = issues.filter((issue) => issue.category === 'done').length;
  return (
    <Card
      title={copy.subIssues}
      meta={copy.subIssuesDone(done, issues.length)}
      bodyClassName='p-1.5'
      action={
        <span
          role='progressbar'
          aria-valuemin={0}
          aria-valuemax={issues.length}
          aria-valuenow={done}
          className='h-1.5 w-20 overflow-hidden rounded-full bg-white/8'
        >
          <span
            className='block h-full rounded-full bg-positive transition-[width] duration-300'
            style={{ width: `${(done / issues.length) * 100}%` }}
          />
        </span>
      }
    >
      <ul>
        {issues.map((issue) => (
          <li key={issue.id}>
            <button
              type='button'
              className={ROW}
              onClick={() =>
                void navigate({
                  to: '/issues/$instance/$id',
                  params: { instance: String(issue.instanceId), id: String(issue.id) }
                })
              }
            >
              <StatusIcon category={issue.category} />
              <span className='w-14 shrink-0 font-mono text-xs text-foreground-subtle'>
                {issue.key}
              </span>
              <span className='min-w-0 flex-1 truncate'>{issue.title}</span>
              <PersonAvatar person={issue.assignee} instanceId={issue.instanceId} size={20} />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Pull requests the user can link: the cached ones of this host that are not linked yet. */
function RequestPicker({
  instanceId,
  linked,
  onPick
}: {
  instanceId: number;
  linked: LinkedRequest[];
  onPick: (row: MergeRequestRow) => void;
}) {
  const copy = COPY.issues.detail;
  const fixtures = useIssueFixtures();
  const { data: rows = [] } = useQuery(inboxQuery);
  // Sample issues have no real host, so any cached request stands in for one of its own.
  const free = rows.filter(
    (row) =>
      (fixtures || row.instanceId === instanceId) &&
      !linked.some((item) => item.projectId === row.projectId && item.iid === row.iid)
  );
  return (
    <Command>
      <CommandInput placeholder={copy.searchRequests} />
      <CommandList>
        <CommandEmpty>{copy.noRequestsToLink}</CommandEmpty>
        <CommandGroup>
          {free.map((row) => (
            <CommandItem
              key={`${row.instanceId}:${row.projectId}:${row.iid}`}
              value={`${row.iid} ${row.title} ${row.projectPath}`}
              onSelect={() => onPick(row)}
              className='gap-2.5 py-1.5'
            >
              <FaCodeBranch size={12} className='shrink-0 text-foreground-subtle' />
              <span className='w-10 shrink-0 font-mono text-xs text-foreground-subtle'>
                {row.iid}
              </span>
              <span className='min-w-0 flex-1 truncate'>{row.title}</span>
              <span className='max-w-24 shrink-0 truncate text-xs text-foreground-subtle'>
                {row.projectPath}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

/** Pull requests linked to the issue. One Kensa knows opens its own review page. */
export function LinkedRequests({
  issue,
  requests
}: {
  issue: Pick<Issue, 'instanceId' | 'id'>;
  requests: LinkedRequest[];
}) {
  const copy = COPY.issues.detail;
  const navigate = useNavigate();
  const { instances } = useIssueInstances();
  const { link, unlink } = useRequestLinks();
  const [picking, setPicking] = useState(false);
  const open = (request: LinkedRequest) => {
    if (request.instanceId !== 0) {
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(request.instanceId),
          project: String(request.projectId),
          iid: String(request.iid)
        }
      });
    } else {
      void openUrl(request.webUrl);
    }
  };
  const mark = (request: LinkedRequest) =>
    hostOf(instances.find((instance) => instance.id === request.instanceId)).mark;
  const pick = (row: MergeRequestRow) => {
    setPicking(false);
    link.mutate({
      instanceId: issue.instanceId,
      projectId: row.projectId,
      iid: row.iid,
      issueId: issue.id,
      request: {
        instanceId: row.instanceId,
        projectId: row.projectId,
        iid: row.iid,
        title: row.title,
        webUrl: row.webUrl
      }
    });
  };
  return (
    <Card
      title={copy.requests}
      meta={requests.length > 0 ? String(requests.length) : undefined}
      bodyClassName='p-1.5'
      action={
        <Popover open={picking} onOpenChange={setPicking}>
          <PopoverTrigger
            aria-label={copy.linkRequest}
            data-tip={copy.linkRequest}
            className='grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-white/8 hover:text-foreground'
          >
            <FaPlus size={10} />
          </PopoverTrigger>
          <PopoverContent align='end' className='w-[380px] gap-0 p-0'>
            <RequestPicker instanceId={issue.instanceId} linked={requests} onPick={pick} />
          </PopoverContent>
        </Popover>
      }
    >
      {requests.length === 0 ? (
        <p className='px-2.5 py-2 text-[13px] text-foreground-subtle'>{copy.noRequests}</p>
      ) : (
        <ul>
          {requests.map((request) => (
            <li
              key={`${request.instanceId}:${request.projectId}:${request.iid}:${request.webUrl}`}
              className='group/item flex items-center rounded-lg transition-colors hover:bg-white/5'
            >
              <button
                type='button'
                className='flex h-10 min-w-0 flex-1 items-center gap-3 px-2.5 text-left text-[13.5px]'
                onClick={() => open(request)}
              >
                <FaCodeBranch size={12} className='text-foreground-subtle' />
                <span className='w-14 shrink-0 font-mono text-xs text-foreground-subtle'>
                  {mark(request)}
                  {request.iid}
                </span>
                <span className='min-w-0 flex-1 truncate'>{request.title}</span>
              </button>
              <button
                type='button'
                aria-label={copy.unlinkRequest}
                data-tip={copy.unlinkRequest}
                onClick={() =>
                  unlink.mutate({
                    instanceId: issue.instanceId,
                    projectId: request.projectId,
                    iid: request.iid,
                    issueId: issue.id,
                    request
                  })
                }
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

/** Commits linked to the issue. They open on the host, which Kensa does not show commits of. */
export function LinkedCommits({ commits }: { commits: LinkedCommit[] }) {
  const copy = COPY.issues.detail;
  if (commits.length === 0) return null;
  return (
    <Card title={copy.commits} meta={String(commits.length)} bodyClassName='p-1.5'>
      <ul>
        {commits.map((commit) => (
          <li key={commit.sha}>
            <button
              type='button'
              className={ROW}
              disabled={commit.webUrl === ''}
              onClick={() => void openUrl(commit.webUrl)}
            >
              <FaCodeCommit size={14} className='text-foreground-subtle' />
              <span className='w-14 shrink-0 font-mono text-xs text-foreground-subtle'>
                {commit.sha.slice(0, 7)}
              </span>
              <span className='min-w-0 flex-1 truncate'>{commit.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
