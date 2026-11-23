import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { FaPlus } from 'react-icons/fa';

import { FilterChip } from '@/components/global/filter-chip';
import { TableGroup, TableHeader } from '@/components/global/mr-table';
import { Button } from '@/components/ui/button';
import { EMPTY_SYNC, INBOX_SYNC_KEY, type InboxSyncState } from '@/hooks/use-inbox-sync';
import { useOpenMergeRequest } from '@/hooks/use-open-merge-request';
import { useSnooze } from '@/hooks/use-snooze';
import type { MergeRequestRow } from '@/lib/ipc';
import { inboxQuery, instancesQuery, pastMergeRequestsQuery } from '@/lib/queries';
import { useShellActions } from '@/lib/shell-context';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

export const Route = createFileRoute('/inbox/')({ component: InboxPage });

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

const unique = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));

const STATUSES = [COPY.inbox.views.open, COPY.inbox.views.merged, COPY.inbox.views.closed];

function InboxPage() {
  const openOverview = useOpenMergeRequest();
  const [tab, setTab] = useState<'needs' | 'waiting' | 'snoozed'>('needs');
  const snooze = useSnooze();
  const [status, setStatus] = useState<string[]>(STATUSES);
  const [repositories, setRepositories] = useState<string[]>([]);
  const [authors, setAuthors] = useState<string[]>([]);
  const [conflictsOnly, setConflictsOnly] = useState(false);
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
      rows:
        shows(copy.views.merged) && tab !== 'snoozed'
          ? byAge([...(merged.data ?? [])]).reverse()
          : []
    },
    {
      title: copy.views.closed,
      rows:
        shows(copy.views.closed) && tab !== 'snoozed'
          ? byAge([...(closed.data ?? [])]).reverse()
          : []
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
      </div>
      <div className='mt-4 flex items-center gap-2 pb-2.5'>
        <Seg
          value={tab}
          options={[
            { value: 'needs', label: copy.tabs.needs },
            { value: 'waiting', label: copy.tabs.waiting },
            { value: 'snoozed', label: copy.tabs.snoozed }
          ]}
          onChange={setTab}
        />
        <FilterChip
          label={copy.filters.status}
          options={STATUSES}
          selected={status}
          onChange={setStatus}
        />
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
      </div>
    </div>
  );

  return (
    <section className='flex min-h-0 flex-1 flex-col'>
      {header}
      <TableHeader />
      <div className='flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-6 pb-6'>
        {loading ? (
          <p className='py-10 text-center text-xs text-foreground-subtle'>{COPY.mrList.loading}</p>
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
        {tab !== 'snoozed' && snooze.snoozedCount > 0 && (
          <p className='pt-1 text-xs text-foreground-subtle'>
            {copy.snoozedFooter(snooze.snoozedCount)} ·{' '}
            <button
              type='button'
              onClick={() => setTab('snoozed')}
              className='text-foreground-muted underline-offset-2 hover:text-foreground hover:underline'
            >
              {copy.showSnoozed}
            </button>
          </p>
        )}
      </div>
    </section>
  );
}
