import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FaPlus } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { FilterChip } from '@/components/global/filter-chip';
import { Markdown } from '@/components/global/markdown';
import { mrParams, rowKey, TableGroup, TableHeader } from '@/components/global/mr-table';
import { Button } from '@/components/ui/button';
import { EMPTY_SYNC, INBOX_SYNC_KEY, type InboxSyncState } from '@/hooks/use-inbox-sync';
import { useOpenMergeRequest } from '@/hooks/use-open-merge-request';
import { useSetting } from '@/hooks/use-setting';
import { useSnooze } from '@/hooks/use-snooze';
import { formatAge } from '@/lib/format';
import type { MergeRequestRow } from '@/lib/ipc';
import { toUnixSeconds } from '@/lib/people';
import {
  inboxQuery,
  instancesQuery,
  mergeRequestQuery,
  pastMergeRequestsQuery
} from '@/lib/queries';
import { useShellActions } from '@/lib/shell-context';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

export const Route = createFileRoute('/inbox/')({ component: InboxPage });

function reasonLine(row: MergeRequestRow) {
  if (row.hasConflicts) return { text: COPY.inbox.conflicts, tone: 'text-negative' };
  if (row.reason === 'review') return { text: COPY.inbox.reasons.review, tone: 'text-info' };
  if (row.reason === 'assigned') return { text: COPY.inbox.reasons.assigned, tone: 'text-info' };
  return { text: COPY.inbox.reasons.mine, tone: 'text-foreground-subtle' };
}

/** The design's segmented control. */
function Seg<T extends string>({
  value,
  options,
  onChange
}: {
  value: T;
  options: Array<{ value: T; label: string; disabled?: boolean }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className='inline-flex gap-0.5 rounded-[10px] bg-well p-[3px] ring-1 ring-white/7'>
      {options.map((option) => (
        <button
          key={option.value}
          type='button'
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            'inline-flex h-[26px] items-center gap-1.5 rounded-[7px] px-3 text-[12.5px] font-medium text-foreground-muted transition-colors hover:text-foreground disabled:opacity-40 disabled:hover:text-foreground-muted',
            value === option.value &&
              'bg-secondary text-foreground shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_6%,transparent),inset_0_1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

type SplitRowProps = {
  row: MergeRequestRow;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
};

/** A row of the split layout: a narrow card, with the preview on the right. */
function SplitRow({ row, selected, onSelect, onOpen }: SplitRowProps) {
  const reason = reasonLine(row);
  return (
    <button
      type='button'
      onClick={onSelect}
      onDoubleClick={onOpen}
      className={cn(
        'relative flex w-full gap-2.5 rounded-[10px] py-2.5 pr-3 pl-3.5 text-left transition-colors hover:bg-white/4',
        selected &&
          'bg-sidebar-active shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_7%,transparent)] hover:bg-sidebar-active'
      )}
    >
      {row.reason === 'review' && (
        <span className='absolute top-4 left-1 size-[5px] rounded-full bg-info' aria-hidden />
      )}
      <Avatar
        name={row.author.name}
        instanceId={row.instanceId}
        src={row.author.avatarUrl}
        size={24}
        className='mt-0.5'
      />
      <span className='min-w-0 flex-1'>
        <span className='flex items-center gap-1.5'>
          <span className='inline-flex items-center gap-1.5 font-mono text-[11px] text-foreground-muted'>
            <span className='size-1.5 rounded-full bg-[#FC6D26]' />
            GL
          </span>
          <span className='min-w-0 truncate font-mono text-[11.5px] text-foreground-subtle'>
            {row.projectPath.split('/').pop()} !{row.iid}
          </span>
          <span className='flex-1' />
          <span className='text-[11.5px] text-foreground-subtle tabular-nums'>
            {formatAge(toUnixSeconds(row.updatedAt))}
          </span>
        </span>
        <span className='mt-0.5 flex items-center gap-1.5'>
          <span className='truncate text-[13.5px] font-medium'>{row.title}</span>
          {row.draft && (
            <span className='shrink-0 rounded bg-white/6 px-1.5 py-px text-[10.5px] text-foreground-muted'>
              {COPY.inbox.draft}
            </span>
          )}
        </span>
        <span className={cn('mt-0.5 block truncate text-xs', reason.tone)}>
          {reason.text} · {row.author.name}
        </span>
      </span>
    </button>
  );
}

/** The right side of the split layout: a quick look at the selected merge request. */
function Preview({ row }: { row: MergeRequestRow }) {
  const { data } = useQuery(mergeRequestQuery(row.instanceId, row.projectId, row.iid));
  const reason = reasonLine(row);
  return (
    <aside className='flex min-w-0 flex-1 flex-col overflow-y-auto p-6'>
      <p className='font-mono text-xs text-foreground-subtle'>
        {row.projectPath} !{row.iid}
      </p>
      <h2 className='mt-1 text-[20px] leading-7 font-semibold tracking-tight'>{row.title}</h2>
      <div className='mt-3 flex flex-wrap items-center gap-2 text-[13px] text-foreground-muted'>
        <Avatar
          name={row.author.name}
          instanceId={row.instanceId}
          src={row.author.avatarUrl}
          size={22}
        />
        <span className='font-medium text-foreground'>{row.author.name}</span>
        <span>·</span>
        <span>{formatAge(toUnixSeconds(row.updatedAt))} ago</span>
        <span className='rounded-md bg-[#1c1c1a] px-2 py-0.5 font-mono text-xs ring-1 ring-white/7'>
          {COPY.mr.branches(row.sourceBranch, row.targetBranch)}
        </span>
      </div>
      <div className='mt-5 rounded-xl bg-well p-4 ring-1 ring-white/7'>
        <p className={cn('text-[13px] font-medium', reason.tone)}>{reason.text}</p>
        <p className='mt-1 text-xs leading-5 text-foreground-subtle'>
          {data
            ? COPY.inbox.previewStatus(
                data.mergeStatus.replaceAll('_', ' '),
                data.approvals?.approvalsLeft ?? 0
              )
            : COPY.mr.loading}
        </p>
      </div>
      <div className='mt-5 flex gap-2'>
        <Button render={<Link to='/mr/$instance/$project/$iid/changes' params={mrParams(row)} />}>
          {COPY.inbox.startReview}
        </Button>
        <Button
          variant='secondary'
          render={<Link to='/mr/$instance/$project/$iid' params={mrParams(row)} />}
        >
          {COPY.inbox.overview}
        </Button>
        <Button variant='ghost' onClick={() => void openUrl(row.webUrl)}>
          {COPY.mr.openInGitlab}
        </Button>
      </div>
      {data && (
        <>
          {data.labels.length > 0 && (
            <div className='mt-5 flex flex-wrap gap-1.5'>
              {data.labels.map((label) => (
                <span
                  key={label}
                  className='rounded-md bg-secondary px-2 py-0.5 text-xs text-foreground-muted'
                >
                  {label}
                </span>
              ))}
            </div>
          )}
          {data.description.trim() && (
            <div className='mt-5 border-t border-white/6 pt-4'>
              <Markdown
                source={data.description}
                instanceId={row.instanceId}
                projectId={row.projectId}
                projectPath={row.projectPath}
              />
            </div>
          )}
        </>
      )}
    </aside>
  );
}

const unique = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));

const STATUSES = [COPY.inbox.views.open, COPY.inbox.views.merged, COPY.inbox.views.closed];

function InboxPage() {
  const openOverview = useOpenMergeRequest();
  const [tab, setTab] = useState<'needs' | 'waiting' | 'snoozed'>('needs');
  const snooze = useSnooze();
  const [status, setStatus] = useState<string[]>(STATUSES);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [layout, setLayout] = useSetting('inboxLayout');
  const [repositories, setRepositories] = useState<string[]>([]);
  const [authors, setAuthors] = useState<string[]>([]);
  const [conflictsOnly, setConflictsOnly] = useState(false);
  const split = layout === 'split';
  const shows = (label: string) => status.includes(label);
  const { addLocalRepo } = useShellActions();
  const { data: instances = [], isSuccess: hostsLoaded } = useQuery(instancesQuery);
  const { data: open = [] } = useQuery(inboxQuery);
  const merged = useQuery({
    ...pastMergeRequestsQuery('merged'),
    enabled: shows(COPY.inbox.views.merged)
  });
  const closed = useQuery({
    ...pastMergeRequestsQuery('closed'),
    enabled: shows(COPY.inbox.views.closed)
  });
  const { data: sync = EMPTY_SYNC } = useQuery<InboxSyncState>({
    queryKey: INBOX_SYNC_KEY,
    queryFn: () => EMPTY_SYNC,
    staleTime: Infinity
  });
  const copy = COPY.inbox;

  if (hostsLoaded && instances.length === 0) {
    return (
      <section className='grid flex-1 place-items-center p-8'>
        <div className='flex max-w-sm flex-col items-center gap-3 text-center'>
          <h1 className='text-[17px] font-semibold tracking-tight'>{copy.notConnectedTitle}</h1>
          <p className='text-[13px] leading-5 text-foreground-muted'>{copy.notConnectedBody}</p>
          <div className='mt-1 flex gap-2'>
            <Button render={<Link to='/settings/connections' />}>{copy.connect}</Button>
            <Button variant='secondary' onClick={addLocalRepo}>
              {COPY.localRepo.add}
            </Button>
          </div>
        </div>
      </section>
    );
  }

  const repoName = (row: MergeRequestRow) => row.projectPath;
  const keep = (row: MergeRequestRow) =>
    (repositories.length === 0 || repositories.includes(repoName(row))) &&
    (authors.length === 0 || authors.includes(row.author.name)) &&
    (!conflictsOnly || row.hasConflicts);
  // Oldest first: the one that has waited longest comes first.
  const byAge = (rows: MergeRequestRow[]) =>
    rows.filter(keep).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  const openRows = shows(copy.views.open) ? byAge([...open]) : [];
  // Snoozed ones leave the other tabs until the day is over.
  const awake = openRows.filter((row) => !snooze.isSnoozed(row));
  const groups = [
    ...(tab === 'needs'
      ? [
          { title: copy.groups.review, rows: awake.filter((row) => row.reason === 'review') },
          { title: copy.groups.assigned, rows: awake.filter((row) => row.reason === 'assigned') }
        ]
      : []),
    ...(tab === 'waiting'
      ? [
          {
            title: copy.tabs.waiting,
            rows: awake.filter((row) => row.reason === 'mine' || row.reviewing)
          }
        ]
      : []),
    ...(tab === 'snoozed'
      ? [{ title: copy.tabs.snoozed, rows: openRows.filter((row) => snooze.isSnoozed(row)) }]
      : []),
    {
      title: copy.views.merged,
      rows: shows(copy.views.merged) ? byAge([...(merged.data ?? [])]).reverse() : []
    },
    {
      title: copy.views.closed,
      rows: shows(copy.views.closed) ? byAge([...(closed.data ?? [])]).reverse() : []
    }
  ];
  const source = [
    ...(shows(copy.views.open) ? open : []),
    ...(shows(copy.views.merged) ? (merged.data ?? []) : []),
    ...(shows(copy.views.closed) ? (closed.data ?? []) : [])
  ];
  const oldestFirst = groups.flatMap((group) => group.rows);
  const needsCount = open.filter((row) => row.reason === 'review').length;
  const loading =
    (shows(copy.views.merged) && merged.isPending) ||
    (shows(copy.views.closed) && closed.isPending);
  const selected = oldestFirst.find((row) => rowKey(row) === selectedKey) ?? oldestFirst[0] ?? null;

  const empty = (
    <div className='px-4 py-12 text-center'>
      <p className='text-[13px] font-medium'>
        {sync.running || sync.at === null ? copy.refreshing : copy.emptyTitle}
      </p>
      {sync.at !== null && <p className='mt-1 text-xs text-foreground-subtle'>{copy.emptyBody}</p>}
    </div>
  );

  const header = (
    <div className='px-6 pt-5'>
      <div className='flex items-center gap-3'>
        <h1 className='text-[22px] leading-7 font-semibold tracking-[-0.015em]'>{copy.title}</h1>
        <span className='text-sm text-foreground-subtle tabular-nums'>{needsCount}</span>
        <span className='flex-1' />
        {sync.errors.length > 0 && (
          <span className='text-xs text-negative' data-tip={sync.errors.join(' · ')}>
            {copy.syncFailed}
          </span>
        )}
        <Seg
          value={split ? 'split' : 'table'}
          options={[
            { value: 'split', label: copy.layouts.split },
            { value: 'table', label: copy.layouts.table }
          ]}
          onChange={setLayout}
        />
      </div>
      <div className='mt-4 flex items-center gap-2 pb-2.5'>
        <Seg
          value={tab}
          options={[
            { value: 'needs', label: copy.tabs.needs },
            { value: 'waiting', label: copy.tabs.waiting },
            { value: 'snoozed', label: copy.tabs.snoozed }
          ]}
          onChange={(next) => {
            setTab(next);
            setSelectedKey(null);
          }}
        />
        <FilterChip
          label={copy.filters.status}
          options={STATUSES}
          selected={status}
          onChange={(next) => {
            setStatus(next);
            setSelectedKey(null);
          }}
        />
        {!split && (
          <>
            <FilterChip
              label={copy.filters.repository}
              options={unique(source.map(repoName))}
              selected={repositories}
              onChange={setRepositories}
            />
            <FilterChip
              label={copy.filters.author}
              options={unique(source.map((row) => row.author.name))}
              selected={authors}
              onChange={setAuthors}
            />
            <button
              type='button'
              onClick={() => setConflictsOnly((value) => !value)}
              className={cn(
                'inline-flex h-8 items-center gap-2 rounded-[10px] bg-[#1A1A19] pr-3 pl-2.5 text-[13.5px] text-foreground-muted shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_7%,transparent)] transition-colors hover:text-foreground',
                conflictsOnly && 'text-foreground'
              )}
            >
              <FaPlus size={10} className='text-foreground-subtle' />
              {copy.filters.conflictsOnly}
            </button>
          </>
        )}
      </div>
    </div>
  );

  if (!split) {
    return (
      <section className='flex min-h-0 flex-1 flex-col'>
        {header}
        <TableHeader />
        <div className='flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-6 pb-6'>
          {loading ? (
            <p className='py-10 text-center text-xs text-foreground-subtle'>
              {COPY.mrList.loading}
            </p>
          ) : oldestFirst.length === 0 ? (
            empty
          ) : (
            groups.map((group) => (
              <TableGroup
                key={group.title}
                title={group.title}
                rows={group.rows}
                onOpen={openOverview}
                snoozeFor={(row) => ({
                  active: snooze.isSnoozed(row),
                  toggle: () => snooze.toggle(row)
                })}
              />
            ))
          )}
        </div>
      </section>
    );
  }

  return (
    <section className='flex min-h-0 flex-1'>
      <div className='flex w-[400px] shrink-0 flex-col shadow-[inset_-1px_0_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
        {header}
        <div className='min-h-0 flex-1 overflow-y-auto px-2 pt-1 pb-4'>
          {loading ? (
            <p className='py-8 text-center text-xs text-foreground-subtle'>{COPY.mrList.loading}</p>
          ) : oldestFirst.length === 0 ? (
            empty
          ) : (
            oldestFirst.map((row) => (
              <SplitRow
                key={rowKey(row)}
                row={row}
                selected={selected !== null && rowKey(row) === rowKey(selected)}
                onSelect={() => setSelectedKey(rowKey(row))}
                onOpen={() => openOverview(row)}
              />
            ))
          )}
        </div>
      </div>
      {selected ? (
        <Preview key={rowKey(selected)} row={selected} />
      ) : (
        <div className='grid min-w-0 flex-1 place-items-center text-[13px] text-foreground-subtle'>
          {copy.nothingSelected}
        </div>
      )}
    </section>
  );
}
