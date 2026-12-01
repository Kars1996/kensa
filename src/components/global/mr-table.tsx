import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FaCheck, FaChevronDown, FaRegClock, FaRegComment, FaTimes } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { Private } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
import { useSetting } from '@/hooks/use-setting';
import { evaluateFlags, summarizePatch } from '@/lib/flags';
import { formatAge } from '@/lib/format';
import { hostOf } from '@/lib/hosts';
import type { MergeRequestRow } from '@/lib/ipc';
import { toUnixSeconds } from '@/lib/people';
import { instancesQuery, mergeRequestPatchQuery, mergeRequestQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

export const rowKey = (row: MergeRequestRow) => `${row.instanceId}:${row.projectId}:${row.iid}`;

export function mrParams(row: MergeRequestRow) {
  return {
    instance: String(row.instanceId),
    project: String(row.projectId),
    iid: String(row.iid)
  };
}

const TABLE_COLUMNS =
  'grid grid-cols-[36px_170px_minmax(0,1fr)_84px_104px_36px_56px_56px_70px_24px] gap-3';

/** `true` once the element has been on screen. Detail requests wait for it, so a long table stays cheap. */
function useSeen() {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || seen) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setSeen(true);
        observer.disconnect();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen]);
  return { ref, seen };
}

const CI_STYLE: Record<string, string> = {
  success: 'bg-positive text-[#0c0c0b]',
  failed: 'bg-negative text-[#0c0c0b]',
  running: 'bg-info text-[#0c0c0b]',
  pending: 'bg-warning text-[#0c0c0b]',
  canceled: 'bg-foreground-subtle text-[#0c0c0b]',
  manual: 'bg-foreground-subtle text-[#0c0c0b]'
};

function CiDot({ status }: { status: string | null }) {
  if (!status) return <span className='text-center text-xs text-foreground-subtle'>—</span>;
  const style = CI_STYLE[status] ?? 'bg-foreground-subtle text-[#0c0c0b]';
  return (
    <span
      data-tip={status}
      className={cn('grid size-4 place-items-center justify-self-center rounded-full', style)}
    >
      {status === 'success' && <FaCheck size={8} />}
      {status === 'failed' && <FaTimes size={8} />}
    </span>
  );
}

/** How many files tripped a flag rule. Nothing shows until the patch has been read. */
function FlagsCell({ flagged }: { flagged: number | null }) {
  if (flagged === null) return <span className='text-xs text-foreground-subtle'>—</span>;
  if (flagged === 0)
    return <span className='text-xs text-foreground-subtle'>{COPY.inbox.noFlags}</span>;
  return <span className='text-xs text-warning'>{COPY.inbox.flaggedFiles(flagged)}</span>;
}

/** S, M or L from the number of files, then the lines when the host gave them. */
function SizeCell({
  files,
  added,
  removed
}: {
  files: number | null;
  added: number | null;
  removed: number | null;
}) {
  if (files === null) return <span className='text-xs text-foreground-subtle'>—</span>;
  const lines = added !== null && removed !== null ? added + removed : null;
  const size =
    lines !== null
      ? lines <= 50
        ? 'S'
        : lines <= 300
          ? 'M'
          : 'L'
      : files <= 3
        ? 'S'
        : files <= 10
          ? 'M'
          : 'L';
  return (
    <span
      className='inline-flex items-center gap-1.5 text-xs tabular-nums'
      data-tip={COPY.inbox.filesChanged(files)}
    >
      <span className='grid size-4 place-items-center rounded bg-white/7 text-[10px] font-medium text-foreground-muted'>
        {size}
      </span>
      {added !== null && removed !== null ? (
        <span className='font-mono text-[11px]'>
          <span className='text-positive'>+{added}</span>{' '}
          <span className='text-negative'>−{removed}</span>
        </span>
      ) : (
        <span className='text-foreground-subtle'>{files}</span>
      )}
    </span>
  );
}

/** One row of the table. Pipeline and approvals load once the row is on screen. */
export function TableRow({
  row,
  onOpen,
  badges,
  snooze
}: {
  row: MergeRequestRow;
  onOpen: () => void;
  badges?: ReactNode;
  /** Shows the snooze button on hover. */
  snooze?: { active: boolean; toggle: () => void };
}) {
  const { ref, seen } = useSeen();
  const { data: instances = [] } = useQuery(instancesQuery);
  const host = hostOf(instances.find((item) => item.id === row.instanceId));
  const { data } = useQuery({
    ...mergeRequestQuery(row.instanceId, row.projectId, row.iid),
    enabled: seen
  });
  const approvals = data?.approvals;
  // The patch is read once per head commit and kept, so each row costs one request the first
  // time it scrolls into view, and the review page reuses it.
  const headSha = data?.headSha ?? row.headSha ?? '';
  const { data: patch } = useQuery({
    ...mergeRequestPatchQuery(row.instanceId, row.projectId, row.iid, headSha),
    enabled: seen && headSha !== ''
  });
  const [flagRules] = useSetting('flagRules');
  const [categories] = useSetting('fileCategories');
  const summary = useMemo(() => {
    if (patch === undefined) return null;
    const files = summarizePatch(patch);
    return {
      files: files.length,
      added: files.reduce((sum, file) => sum + file.added, 0),
      removed: files.reduce((sum, file) => sum + file.removed, 0),
      flagged: new Set(evaluateFlags(flagRules, categories, files).flatMap((flag) => flag.files))
        .size
    };
  }, [patch, flagRules, categories]);
  return (
    <RowMenu
      items={() => [
        { label: COPY.inbox.menu.open, onSelect: onOpen },
        { label: COPY.inbox.menu.web, onSelect: () => void openUrl(row.webUrl) },
        {
          label: COPY.inbox.menu.copyLink,
          onSelect: () => void navigator.clipboard.writeText(row.webUrl)
        },
        {
          label: COPY.inbox.menu.copyTitle,
          onSelect: () => void navigator.clipboard.writeText(row.title)
        },
        'separator',
        {
          label: snooze?.active ? COPY.inbox.unsnooze : COPY.inbox.snooze,
          hidden: !snooze,
          onSelect: () => snooze?.toggle()
        }
      ]}
    >
      <div ref={ref} className='group/row relative'>
        <button
          type='button'
          onClick={onOpen}
          className={cn(
            TABLE_COLUMNS,
            'h-[38px] w-full items-center rounded-lg px-2.5 text-left transition-colors hover:bg-[#1F1F1D]'
          )}
        >
          <span className='inline-flex items-center gap-[5px] font-mono text-[11px] text-foreground-muted'>
            <span className={cn('size-1.5 rounded-full', host.dot)} />
            {host.short}
          </span>
          <span className='truncate font-mono text-[12.5px] text-foreground-subtle'>
            <Private kind='path'>{row.projectPath.split('/').pop()}</Private>{' '}
            <span className='text-foreground-muted'>
              {host.mark}
              {row.iid}
            </span>
          </span>
          <span className='flex min-w-0 items-center gap-2'>
            <span className='truncate text-sm'>
              <Private kind='title'>{row.title}</Private>
            </span>
            {row.draft && (
              <span className='shrink-0 rounded-md bg-white/6 px-1.5 py-px text-[11px] text-foreground-muted'>
                {COPY.inbox.draft}
              </span>
            )}
            {row.hasConflicts && (
              <span className='shrink-0 rounded-md bg-negative/12 px-1.5 py-px text-[11px] text-negative'>
                {COPY.inbox.conflictsShort}
              </span>
            )}
            {badges}
          </span>
          <FlagsCell flagged={summary?.flagged ?? null} />
          <SizeCell
            files={summary?.files ?? data?.filesChanged ?? null}
            added={summary?.added ?? data?.linesAdded ?? null}
            removed={summary?.removed ?? data?.linesRemoved ?? null}
          />
          <CiDot status={data?.pipelineStatus ?? null} />
          <span className='text-[12.5px] text-foreground-muted tabular-nums'>
            {approvals
              ? `${approvals.approvalsRequired - approvals.approvalsLeft}/${approvals.approvalsRequired}`
              : '—'}
          </span>
          <span className='inline-flex items-center gap-[5px] text-[12.5px] text-foreground-muted'>
            {row.comments > 0 && (
              <>
                <FaRegComment size={11} />
                {row.comments}
              </>
            )}
          </span>
          <span
            className={cn(
              'text-right text-xs text-foreground-subtle tabular-nums',
              snooze && 'group-hover/row:invisible'
            )}
          >
            {formatAge(toUnixSeconds(row.updatedAt))}
          </span>
          <Avatar
            name={row.author.name}
            instanceId={row.instanceId}
            src={row.author.avatarUrl}
            size={22}
          />
        </button>
        {snooze && (
          <button
            type='button'
            data-tip={snooze.active ? COPY.inbox.unsnooze : COPY.inbox.snooze}
            aria-label={snooze.active ? COPY.inbox.unsnooze : COPY.inbox.snooze}
            onClick={snooze.toggle}
            className='absolute top-1/2 right-[46px] hidden h-6 -translate-y-1/2 items-center gap-1.5 rounded-md bg-[#262624] px-2 text-xs text-foreground-muted group-hover/row:inline-flex hover:text-foreground'
          >
            <FaRegClock size={11} />
            {snooze.active ? COPY.inbox.unsnooze : COPY.inbox.snooze}
          </button>
        )}
      </div>
    </RowMenu>
  );
}

/** A collapsible band, like "Needs your review 3" in the design. */
export function TableGroup({
  title,
  rows,
  onOpen,
  badgesFor,
  snoozeFor
}: {
  title: string;
  rows: MergeRequestRow[];
  onOpen: (row: MergeRequestRow) => void;
  badgesFor?: (row: MergeRequestRow) => ReactNode;
  snoozeFor?: (row: MergeRequestRow) => { active: boolean; toggle: () => void };
}) {
  const [open, setOpen] = useState(true);
  if (rows.length === 0) return null;
  return (
    <section className='flex flex-col gap-px'>
      <button
        type='button'
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className='flex h-[30px] items-center gap-2 rounded-lg bg-[#1A1A19] px-2.5 text-[13px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_5%,transparent)]'
      >
        <FaChevronDown
          size={10}
          className={cn(
            'text-foreground-subtle transition-transform duration-150',
            !open && '-rotate-90'
          )}
        />
        <span className='font-medium'>{title}</span>
        <span className='text-foreground-subtle tabular-nums'>{rows.length}</span>
      </button>
      {open && (
        <div className='pt-px'>
          {rows.map((row) => (
            <TableRow
              key={rowKey(row)}
              row={row}
              onOpen={() => onOpen(row)}
              badges={badgesFor?.(row)}
              snooze={snoozeFor?.(row)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function TableHeader() {
  const columns = COPY.inbox.columns;
  return (
    <div
      className={cn(
        TABLE_COLUMNS,
        'px-[34px] pt-3.5 pb-1.5 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'
      )}
    >
      <span />
      <span>{columns.repository}</span>
      <span>{columns.title}</span>
      <span>{columns.flags}</span>
      <span>{columns.size}</span>
      <span className='text-center'>{columns.ci}</span>
      <span>{columns.approvals}</span>
      <span />
      <span className='text-right'>{columns.waiting}</span>
      <span />
    </div>
  );
}
