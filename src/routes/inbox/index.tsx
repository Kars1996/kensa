import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';

import { Avatar } from '@/components/global/avatar';
import { Markdown } from '@/components/global/markdown';
import { Button } from '@/components/ui/button';
import { EMPTY_SYNC, INBOX_SYNC_KEY, type InboxSyncState } from '@/hooks/use-inbox-sync';
import { useSetting } from '@/hooks/use-setting';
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

type Tab = 'needs' | 'mine' | 'merged' | 'closed';
const TABS: Tab[] = ['needs', 'mine', 'merged', 'closed'];

const rowKey = (row: MergeRequestRow) => `${row.instanceId}:${row.projectId}:${row.iid}`;

/** Which day-group a time falls into, newest groups first. */
function dayGroup(iso: string, now = Date.now()) {
  const time = Date.parse(iso);
  const startOfDay = new Date(now).setHours(0, 0, 0, 0);
  if (time >= startOfDay) return 0;
  if (time >= startOfDay - 86_400_000) return 1;
  if (time >= startOfDay - 6 * 86_400_000) return 2;
  return 3;
}

function reasonLine(row: MergeRequestRow) {
  if (row.hasConflicts) return { text: COPY.inbox.conflicts, tone: 'text-negative' };
  if (row.reason === 'review') return { text: COPY.inbox.reasons.review, tone: 'text-info' };
  if (row.reason === 'assigned') return { text: COPY.inbox.reasons.assigned, tone: 'text-info' };
  return { text: COPY.inbox.reasons.mine, tone: 'text-foreground-subtle' };
}

type ListRowProps = {
  row: MergeRequestRow;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
};

function ListRow({ row, selected, onSelect, onOpen }: ListRowProps) {
  const reason = reasonLine(row);
  return (
    <button
      type='button'
      onClick={onSelect}
      onDoubleClick={onOpen}
      className={cn(
        'relative flex w-full gap-2.5 rounded-[10px] py-2.5 pr-3 pl-3.5 text-left transition-colors hover:bg-white/4',
        selected &&
          'bg-sidebar-active shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] hover:bg-sidebar-active'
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
          {row.comments > 0 && (
            <span className='rounded-md bg-flag/12 px-1.5 py-px text-[11px] text-flag tabular-nums'>
              {row.comments}
            </span>
          )}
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

/** One full-width row, for the list layout. */
function WideRow({ row, onOpen }: { row: MergeRequestRow; onOpen: () => void }) {
  const reason = reasonLine(row);
  return (
    <button
      type='button'
      onClick={onOpen}
      className='relative flex h-14 w-full items-center gap-3 rounded-lg px-3 text-left transition-colors hover:bg-white/4'
    >
      {row.reason === 'review' && (
        <span
          className='absolute top-1/2 left-0.5 size-[5px] -translate-y-1/2 rounded-full bg-info'
          aria-hidden
        />
      )}
      <Avatar
        name={row.author.name}
        instanceId={row.instanceId}
        src={row.author.avatarUrl}
        size={28}
      />
      <span className='flex min-w-0 flex-1 flex-col justify-center gap-0.5'>
        <span className='flex min-w-0 items-center gap-2'>
          <span className='truncate text-[13.5px] font-medium'>{row.title}</span>
          {row.draft && (
            <span className='shrink-0 rounded bg-white/6 px-1.5 py-px text-[10.5px] text-foreground-muted'>
              {COPY.inbox.draft}
            </span>
          )}
        </span>
        <span className='flex min-w-0 items-center gap-1.5 text-xs text-foreground-subtle'>
          <span className='shrink-0 font-mono'>
            {row.projectPath.split('/').pop()} !{row.iid}
          </span>
          <span>·</span>
          <span className='shrink-0'>{row.author.name}</span>
          <span>·</span>
          <span className='min-w-0 truncate font-mono'>
            {row.sourceBranch} → {row.targetBranch}
          </span>
        </span>
      </span>
      <span className={cn('hidden shrink-0 text-xs md:block', reason.tone)}>{reason.text}</span>
      {row.comments > 0 && (
        <span className='shrink-0 rounded-md bg-flag/12 px-1.5 py-px text-[11px] text-flag tabular-nums'>
          {row.comments}
        </span>
      )}
      <span className='w-10 shrink-0 text-right text-xs text-foreground-subtle tabular-nums'>
        {formatAge(toUnixSeconds(row.updatedAt))}
      </span>
    </button>
  );
}

function Groups({
  rows,
  wide,
  selectedKey,
  onSelect,
  onOpen
}: {
  rows: MergeRequestRow[];
  wide: boolean;
  selectedKey: string | null;
  onSelect: (row: MergeRequestRow) => void;
  onOpen: (row: MergeRequestRow) => void;
}) {
  const groups = COPY.inbox.days.map((label, index) => ({
    label,
    rows: rows.filter((row) => dayGroup(row.updatedAt) === index)
  }));
  return (
    <>
      {groups.map(
        (group) =>
          group.rows.length > 0 && (
            <section key={group.label} className='pb-1'>
              <h2 className='flex items-center gap-2 px-3 pt-3 pb-1 text-xs font-medium text-foreground-subtle'>
                {group.label}
                <span className='tabular-nums'>{group.rows.length}</span>
                <span className='flex-1' />
                <span className='font-normal'>{COPY.inbox.newestFirst}</span>
              </h2>
              {group.rows.map((row) =>
                wide ? (
                  <WideRow key={rowKey(row)} row={row} onOpen={() => onOpen(row)} />
                ) : (
                  <ListRow
                    key={rowKey(row)}
                    row={row}
                    selected={rowKey(row) === selectedKey}
                    onSelect={() => onSelect(row)}
                    onOpen={() => onOpen(row)}
                  />
                )
              )}
            </section>
          )
      )}
    </>
  );
}

function mrParams(row: MergeRequestRow) {
  return {
    instance: String(row.instanceId),
    project: String(row.projectId),
    iid: String(row.iid)
  };
}

/** The right side: a quick look at the selected merge request, with the way into the review. */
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

function InboxPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('needs');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [layout, setLayout] = useSetting('inboxLayout');
  const wide = layout === 'list';
  const { addLocalRepo } = useShellActions();
  const { data: instances = [], isSuccess: hostsLoaded } = useQuery(instancesQuery);
  const { data: open = [] } = useQuery(inboxQuery);
  const merged = useQuery({ ...pastMergeRequestsQuery('merged'), enabled: tab === 'merged' });
  const closed = useQuery({ ...pastMergeRequestsQuery('closed'), enabled: tab === 'closed' });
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

  const needs = open.filter((row) => row.reason === 'review' || row.reason === 'assigned');
  const mine = open.filter((row) => row.reason === 'mine');
  const counts: Record<Tab, number | null> = {
    needs: needs.length,
    mine: mine.length,
    merged: null,
    closed: null
  };
  const rows =
    tab === 'needs'
      ? needs
      : tab === 'mine'
        ? mine
        : tab === 'merged'
          ? (merged.data ?? [])
          : (closed.data ?? []);
  const loading = (tab === 'merged' && merged.isPending) || (tab === 'closed' && closed.isPending);
  const selected = rows.find((row) => rowKey(row) === selectedKey) ?? rows[0] ?? null;
  const openOverview = (row: MergeRequestRow) =>
    void navigate({ to: '/mr/$instance/$project/$iid', params: mrParams(row) });

  return (
    <section className='flex min-h-0 flex-1'>
      <div
        className={cn(
          'flex shrink-0 flex-col',
          wide ? 'min-w-0 flex-1' : 'w-[400px] shadow-[inset_-1px_0_0_rgba(255,255,255,0.06)]'
        )}
      >
        <header className={cn('pt-4 pb-2.5', wide ? 'px-5' : 'px-3.5')}>
          <div className='flex items-center gap-2'>
            <h1 className='text-[18px] font-semibold'>{copy.title}</h1>
            <span className='text-sm text-foreground-subtle tabular-nums'>{needs.length}</span>
            <span className='flex-1' />
            {sync.errors.length > 0 && (
              <span className='text-xs text-negative' title={sync.errors.join(' · ')}>
                {copy.syncFailed}
              </span>
            )}
            <div className='inline-flex gap-0.5 rounded-[10px] bg-well p-[3px] ring-1 ring-white/7'>
              {(['list', 'split'] as const).map((item) => (
                <button
                  key={item}
                  type='button'
                  onClick={() => setLayout(item)}
                  className={cn(
                    'h-[26px] rounded-[7px] px-2.5 text-[12.5px] font-medium text-foreground-muted transition-colors hover:text-foreground',
                    layout === item &&
                      'bg-secondary text-foreground shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]'
                  )}
                >
                  {copy.layouts[item]}
                </button>
              ))}
            </div>
          </div>
          <div className='mt-3 flex gap-1 overflow-x-auto'>
            {TABS.map((item) => (
              <button
                key={item}
                type='button'
                onClick={() => {
                  setTab(item);
                  setSelectedKey(null);
                }}
                className={cn(
                  'inline-flex h-[30px] shrink-0 items-center gap-[7px] rounded-[9px] px-3 text-[13.5px] font-medium whitespace-nowrap text-foreground-muted transition-colors hover:bg-white/4 hover:text-foreground',
                  tab === item &&
                    'bg-secondary text-foreground shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] hover:bg-secondary'
                )}
              >
                {copy.tabs[item]}
                {counts[item] !== null && (
                  <span className='text-xs text-foreground-subtle tabular-nums'>
                    {counts[item]}
                  </span>
                )}
              </button>
            ))}
          </div>
        </header>
        <div className='min-h-0 flex-1 overflow-y-auto px-2 pb-4'>
          {loading ? (
            <p className='px-4 py-8 text-center text-xs text-foreground-subtle'>
              {COPY.mrList.loading}
            </p>
          ) : rows.length === 0 ? (
            <div className='px-4 py-10 text-center'>
              <p className='text-[13px] font-medium'>
                {sync.running || sync.at === null ? copy.refreshing : copy.emptyTitle}
              </p>
              {sync.at !== null && (
                <p className='mt-1 text-xs text-foreground-subtle'>{copy.emptyBody}</p>
              )}
            </div>
          ) : (
            <Groups
              rows={rows}
              wide={wide}
              selectedKey={selected ? rowKey(selected) : null}
              onSelect={(row) => setSelectedKey(rowKey(row))}
              onOpen={openOverview}
            />
          )}
        </div>
      </div>
      {wide ? null : selected ? (
        <Preview key={rowKey(selected)} row={selected} />
      ) : (
        <div className='grid min-w-0 flex-1 place-items-center text-[13px] text-foreground-subtle'>
          {copy.nothingSelected}
        </div>
      )}
    </section>
  );
}
