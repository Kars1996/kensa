import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FaCodeBranch, FaPaperclip, FaPlus, FaSearch, FaTimes } from 'react-icons/fa';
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
import type {
  Issue,
  IssueAttachment,
  LinkedCommit,
  LinkedRequest,
  MergeRequestRow
} from '@/lib/bindings.gen';
import { formatBytes } from '@/lib/format';
import { hostOf } from '@/lib/hosts';
import { pullRequestNumber } from '@/lib/issues-model';
import { useIssueFixtures, useIssueInstances } from '@/lib/issues-queries/core';
import { useRequestLinks, useRequestSearch } from '@/lib/issues-queries/requests';
import { mrKeyOf } from '@/lib/keys';
import { inboxQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { PersonAvatar } from '../../-components/issue-chips';
import { StatusIcon } from '../../-components/issue-icons';
import { StatePill } from '../../-components/request-chip';
import { CreatePrButton } from './issue-create-pr';

const ROW =
  'flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[13.5px] transition-colors hover:bg-white/5';

/** A link to the page of another issue: its state, number, title and who has it. */
export function IssueLinkRow({
  issue,
  meta,
  className
}: {
  issue: Issue;
  meta?: string;
  className?: string;
}) {
  return (
    <Link
      to='/issues/$instance/$id'
      params={{ instance: String(issue.instanceId), id: String(issue.id) }}
      className={cn(ROW, className)}
    >
      <StatusIcon category={issue.category} />
      <span className='w-14 shrink-0 font-mono text-xs text-foreground-subtle'>{issue.key}</span>
      <span className='min-w-0 flex-1 truncate'>{issue.title}</span>
      {meta && <span className='shrink-0 text-xs text-foreground-subtle'>{meta}</span>}
      <PersonAvatar person={issue.assignee} instanceId={issue.instanceId} size={20} />
    </Link>
  );
}

/** The issues under this one, with how many are done. Each opens its own page. */
export function SubIssues({ children: issues }: { children: Issue[] }) {
  const copy = COPY.issues.detail;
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
            <IssueLinkRow issue={issue} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

const sameRequest = (a: MergeRequestRow, b: MergeRequestRow) =>
  a.projectId === b.projectId && a.iid === b.iid;

function RequestItem({
  row,
  onPick,
  forceMount
}: {
  row: MergeRequestRow;
  onPick: (row: MergeRequestRow) => void;
  forceMount?: boolean;
}) {
  return (
    <CommandItem
      value={`${row.iid} ${row.title} ${row.projectPath} ${row.projectId}`}
      forceMount={forceMount}
      onSelect={() => onPick(row)}
      className='gap-2.5 py-1.5'
    >
      <FaCodeBranch size={12} className='shrink-0 text-foreground-subtle' />
      <span className='w-10 shrink-0 font-mono text-xs text-foreground-subtle'>{row.iid}</span>
      <span className='min-w-0 flex-1 truncate'>{row.title}</span>
      <span className='max-w-24 shrink-0 truncate text-xs text-foreground-subtle'>
        {row.projectPath}
      </span>
    </CommandItem>
  );
}

/**
 * Pull requests the user can link. The list is the cached ones of this host that are not linked
 * yet, newest first, and typing filters it with no network call. A footer action asks the host
 * for more: words, a number such as `!123`, or a pasted address. Its answer shows below, labelled
 * as coming from the host.
 */
function RequestPicker({
  instanceId,
  linked,
  onPick
}: {
  instanceId: number;
  linked: LinkedRequest[];
  /** `found` is true for a request that came from the host and not from the cache. */
  onPick: (row: MergeRequestRow, found: boolean) => void;
}) {
  const copy = COPY.issues.detail;
  const fixtures = useIssueFixtures();
  const { data: rows = [] } = useQuery(inboxQuery);
  const search = useRequestSearch(instanceId);
  const [query, setQuery] = useState('');
  const [asked, setAsked] = useState('');
  const isLinked = (row: MergeRequestRow) =>
    linked.some((item) => item.projectId === row.projectId && item.iid === row.iid);
  // Sample issues have no real host, so any cached request stands in for one of its own.
  const cached = rows
    .filter((row) => (fixtures || row.instanceId === instanceId) && !isLinked(row))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const found = (search.data ?? []).filter(
    (row) => !isLinked(row) && !cached.some((known) => sameRequest(known, row))
  );
  const text = query.trim();
  const number = pullRequestNumber(text);
  const ask = () => {
    setAsked(text);
    search.mutate(text);
  };
  return (
    <Command>
      <CommandInput value={query} onValueChange={setQuery} placeholder={copy.searchRequests} />
      <CommandList>
        <CommandEmpty>{text === '' ? copy.noRequestsToLink : copy.noRequestsHere}</CommandEmpty>
        {cached.length > 0 && (
          <CommandGroup heading={copy.inInbox}>
            {cached.map((row) => (
              <RequestItem
                key={mrKeyOf(row)}
                row={row}
                onPick={(picked) => onPick(picked, false)}
              />
            ))}
          </CommandGroup>
        )}
        {(search.isPending || search.isSuccess) && (
          <CommandGroup heading={copy.fromAzure} forceMount>
            {search.isPending && (
              <p className='px-2 py-2 text-[13px] text-foreground-subtle'>{copy.searchingAzure}</p>
            )}
            {search.isSuccess && found.length === 0 && (
              <p className='px-2 py-2 text-[13px] text-foreground-subtle'>{copy.noAzureResults}</p>
            )}
            {found.map((row) => (
              <RequestItem
                key={mrKeyOf(row)}
                row={row}
                forceMount
                onPick={(picked) => onPick(picked, true)}
              />
            ))}
          </CommandGroup>
        )}
        {text !== '' && (
          <CommandGroup forceMount>
            <CommandItem
              value='__search-azure__'
              forceMount
              disabled={search.isPending && asked === text}
              onSelect={ask}
              className='gap-2.5 py-1.5'
            >
              <FaSearch size={11} className='shrink-0 text-foreground-subtle' />
              <span className='min-w-0 flex-1 truncate'>
                {number === null ? copy.searchAzure(text) : copy.lookUpAzure(`!${number}`)}
              </span>
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
}

/** Pull requests linked to the issue. One Kensa knows opens its own review page. */
export function LinkedRequests({ issue, requests }: { issue: Issue; requests: LinkedRequest[] }) {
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
  const pick = (row: MergeRequestRow, found: boolean) => {
    setPicking(false);
    link.mutate({
      // A request from the host may not be in the inbox cache, so the core is told where it is.
      projectPath: found ? row.projectPath : undefined,
      instanceId: issue.instanceId,
      projectId: row.projectId,
      iid: row.iid,
      issueId: issue.id,
      request: {
        instanceId: row.instanceId,
        projectId: row.projectId,
        iid: row.iid,
        title: row.title,
        webUrl: row.webUrl,
        state: 'open',
        repo: row.projectPath,
        author: row.author.name,
        draft: row.draft,
        reviewers: { approved: 0, rejected: 0, waiting: 0 }
      }
    });
  };
  return (
    <Card
      title={copy.requests}
      meta={requests.length > 0 ? String(requests.length) : undefined}
      bodyClassName='p-1.5'
      action={
        <span className='flex items-center gap-1'>
          <CreatePrButton issue={issue} />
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
        </span>
      }
    >
      {requests.length === 0 ? (
        <p className='px-2.5 py-2 text-[13px] text-foreground-subtle'>{copy.noRequests}</p>
      ) : (
        <ul>
          {requests.map((request) => (
            <li
              key={`${mrKeyOf(request)}:${request.webUrl}`}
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
                {(request.reviewers.approved > 0 ||
                  request.reviewers.rejected > 0 ||
                  request.reviewers.waiting > 0) && (
                  <span
                    data-tip={COPY.issues.requests.reviewers(
                      request.reviewers.approved,
                      request.reviewers.rejected,
                      request.reviewers.waiting
                    )}
                    className='hidden shrink-0 text-xs text-foreground-subtle @xl:inline'
                  >
                    {COPY.issues.requests.reviewers(
                      request.reviewers.approved,
                      request.reviewers.rejected,
                      request.reviewers.waiting
                    )}
                  </span>
                )}
                {request.repo && (
                  <span className='hidden max-w-32 shrink-0 truncate text-xs text-foreground-subtle @2xl:inline'>
                    {request.repo}
                  </span>
                )}
                <StatePill state={request.state} draft={request.draft} />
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

/** Files attached to the issue. They open on the host, which asks for its own sign-in. */
export function Attachments({ files }: { files: IssueAttachment[] }) {
  if (files.length === 0) return null;
  return (
    <Card title={COPY.issues.detail.attachments} meta={String(files.length)} bodyClassName='p-1.5'>
      <ul>
        {files.map((file) => (
          <li key={file.webUrl}>
            <button type='button' className={ROW} onClick={() => void openUrl(file.webUrl)}>
              <FaPaperclip size={12} className='text-foreground-subtle' />
              <span className='min-w-0 flex-1 truncate'>{file.name}</span>
              {file.size !== null && (
                <span className='shrink-0 text-xs text-foreground-subtle'>
                  {formatBytes(file.size)}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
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
