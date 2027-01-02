import { useMemo, useState, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FaCheck, FaChevronDown, FaRegClock, FaRegComment, FaTimes } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { Private } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
import { RowCheckbox } from '@/components/global/selection-bar';
import { openHandover } from '@/hooks/use-handover';
import type { ClickModifiers } from '@/hooks/use-range-selection';
import { useSeen } from '@/hooks/use-seen';
import { useSetting } from '@/hooks/use-setting';
import { openWorkFlow } from '@/hooks/use-work-flow';
import { evaluateFlags, summarizePatch } from '@/lib/flags';
import { formatWhen } from '@/lib/format';
import { hostOf } from '@/lib/hosts';
import type { MergeRequestRow } from '@/lib/ipc';
import { mrKeyOf } from '@/lib/keys';
import { fileNameOf } from '@/lib/paths';
import { toUnixSeconds } from '@/lib/people';
import { instancesQuery, mergeRequestPatchQuery, mergeRequestQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY, WORK_COPY } from '@/constants';

import { useReportColumns } from './mr-table-columns';

/** What a table needs to show and change the selection of its rows. */
export type RowSelection = {
  isSelected: (row: MergeRequestRow) => boolean;
  /** Returns `true` when the click was a selection click. `force` toggles with no modifier. */
  onSelect: (row: MergeRequestRow, event: ClickModifiers, force?: boolean) => boolean;
};

// The space between columns is part of each column, so a closed one leaves no gap.
const TABLE_COLUMNS =
  'grid grid-cols-(--table-columns) transition-[grid-template-columns] duration-200 ease-out motion-reduce:transition-none';
const CELL = 'flex min-w-0 items-center overflow-hidden whitespace-nowrap';

/** `true` once the element has been on screen. Detail requests wait for it, so a long table stays cheap. */
const CI_STYLE: Record<string, string> = {
  success: 'bg-positive text-black',
  failed: 'bg-negative text-black',
  running: 'bg-info text-black',
  pending: 'bg-warning text-black',
  canceled: 'bg-foreground-subtle text-black',
  manual: 'bg-foreground-subtle text-black'
};

function CiDot({ status }: { status: string }) {
  const style = CI_STYLE[status] ?? 'bg-foreground-subtle text-black';
  return (
    <span data-tip={status} className={cn('grid size-4 place-items-center rounded-full', style)}>
      {status === 'success' && <FaCheck size={8} />}
      {status === 'failed' && <FaTimes size={8} />}
    </span>
  );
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
  if (files === null) return null;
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
      <span className='grid size-4 place-items-center rounded bg-surface-2 text-[10px] font-medium text-foreground-muted'>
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
function TableRow({
  row,
  onOpen,
  badges,
  snooze,
  selection
}: {
  row: MergeRequestRow;
  onOpen: () => void;
  badges?: ReactNode;
  /** Shift and Ctrl or Cmd clicks select the row, and a checkbox shows on hover. */
  selection?: { selected: boolean; onSelect: (event: ClickModifiers, force?: boolean) => boolean };
  /** Shows the snooze button on hover. */
  snooze?: { active: boolean; toggle: () => void };
}) {
  const { ref, seen } = useSeen();
  const { data: instances = [] } = useQuery(instancesQuery);
  const host = hostOf(instances.find((item) => item.id === row.instanceId));
  const { data, isLoading } = useQuery({
    ...mergeRequestQuery(row.instanceId, row.projectId, row.iid),
    enabled: seen
  });
  const approvals = data?.approvals;
  // The patch is read once per head commit and kept, so each row costs one request the first
  // time it scrolls into view, and the review page reuses it.
  const headSha = data?.headSha ?? row.headSha ?? '';
  const { data: patch, isLoading: patchLoading } = useQuery({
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
  const needed = approvals?.approvalsRequired ?? 0;
  useReportColumns(mrKeyOf(row), seen, {
    loading: isLoading || patchLoading,
    flags: (summary?.flagged ?? 0) > 0,
    ci: Boolean(data?.pipelineStatus),
    approvals: needed > 0
  });
  return (
    <RowMenu
      items={() => [
        { label: COPY.inbox.menu.open, onSelect: onOpen },
        {
          label: WORK_COPY.workOn,
          onSelect: () =>
            openWorkFlow({
              kind: 'request',
              instanceId: row.instanceId,
              projectId: row.projectId,
              iid: row.iid,
              projectPath: row.projectPath,
              sourceBranch: row.sourceBranch,
              title: row.title
            })
        },
        {
          label: WORK_COPY.handover,
          onSelect: () =>
            openHandover({
              kind: 'request',
              instanceId: row.instanceId,
              projectId: row.projectId,
              iid: row.iid
            })
        },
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
          data-tab-path={`/mr/${row.instanceId}/${row.projectId}/${row.iid}`}
          data-tab-title={row.title}
          onClick={(event) => {
            if (selection?.onSelect(event)) return;
            onOpen();
          }}
          // Shift-click would otherwise select the text between two rows.
          onMouseDown={(event) => {
            if (event.shiftKey) event.preventDefault();
          }}
          aria-selected={selection?.selected}
          className={cn(
            TABLE_COLUMNS,
            'h-(--row-h) w-full items-center rounded-lg px-2.5 text-left row-hover',
            selection?.selected && 'bg-selected hover:bg-selected'
          )}
        >
          <span
            className={cn(
              'inline-flex items-center gap-[5px] font-mono text-[11px] text-foreground-muted',
              selection && 'group-hover/row:opacity-0',
              selection?.selected && 'opacity-0'
            )}
          >
            <span className={cn('size-1.5 rounded-full', host.dot)} />
            {host.short}
          </span>
          <span className='truncate pr-3 font-mono text-[12.5px] text-foreground-subtle'>
            <Private kind='path'>{fileNameOf(row.projectPath, '')}</Private>{' '}
            <span className='text-foreground-muted'>
              {host.mark}
              {row.iid}
            </span>
          </span>
          <span className='flex min-w-0 items-center gap-2 pr-3'>
            <span className='truncate text-sm'>
              <Private kind='title'>{row.title}</Private>
            </span>
            {row.draft && <span className='chip shrink-0'>{COPY.inbox.draft}</span>}
            {row.hasConflicts && (
              <span className='shrink-0 rounded-md bg-negative/12 px-1.5 py-px text-[11px] text-negative'>
                {COPY.inbox.conflictsShort}
              </span>
            )}
            {badges}
          </span>
          <span className={CELL}>
            {summary && summary.flagged > 0 && (
              <span className='text-xs text-warning'>
                {COPY.inbox.flaggedFiles(summary.flagged)}
              </span>
            )}
          </span>
          <span className={CELL}>
            <SizeCell
              files={summary?.files ?? data?.filesChanged ?? null}
              added={summary?.added ?? data?.linesAdded ?? null}
              removed={summary?.removed ?? data?.linesRemoved ?? null}
            />
          </span>
          <span className={CELL}>
            {data?.pipelineStatus && <CiDot status={data.pipelineStatus} />}
          </span>
          <span className={cn(CELL, 'text-[12.5px] text-foreground-muted tabular-nums')}>
            {approvals && needed > 0 && `${needed - approvals.approvalsLeft}/${needed}`}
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
              'pr-3 text-right text-xs text-foreground-subtle tabular-nums',
              snooze && 'group-hover/row:invisible'
            )}
          >
            {formatWhen(toUnixSeconds(row.updatedAt))}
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
            className='absolute top-1/2 right-[46px] hidden h-6 -translate-y-1/2 items-center gap-1.5 rounded-md bg-secondary px-2 text-xs text-foreground-muted group-hover/row:inline-flex hover:bg-secondary-hover hover:text-foreground'
          >
            <FaRegClock size={11} />
            {snooze.active ? COPY.inbox.unsnooze : COPY.inbox.snooze}
          </button>
        )}
        {selection && (
          <RowCheckbox
            checked={selection.selected}
            onToggle={(event) => selection.onSelect(event, true)}
            className={cn(
              'absolute top-1/2 left-[17px] -translate-y-1/2',
              selection.selected ? 'opacity-100' : 'opacity-0 group-hover/row:opacity-100'
            )}
          />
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
  snoozeFor,
  selection
}: {
  title: string;
  rows: MergeRequestRow[];
  onOpen: (row: MergeRequestRow) => void;
  badgesFor?: (row: MergeRequestRow) => ReactNode;
  selection?: RowSelection;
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
        className='flex h-[30px] items-center gap-2 rounded-lg bg-control px-2.5 text-[13px] ring-1 ring-line-subtle'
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
              key={mrKeyOf(row)}
              row={row}
              onOpen={() => onOpen(row)}
              badges={badgesFor?.(row)}
              snooze={snoozeFor?.(row)}
              selection={
                selection && {
                  selected: selection.isSelected(row),
                  onSelect: (event, force) => selection.onSelect(row, event, force)
                }
              }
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
    <div className={cn(TABLE_COLUMNS, 'px-[34px] pt-3.5 pb-1.5 eyebrow')}>
      <span />
      <span className={CELL}>{columns.repository}</span>
      <span className={CELL}>{columns.title}</span>
      <span className={CELL}>{columns.flags}</span>
      <span className={CELL}>{columns.size}</span>
      <span className={CELL}>{columns.ci}</span>
      <span className={CELL}>{columns.approvals}</span>
      <span />
      <span className={cn(CELL, 'justify-end pr-3')}>{columns.waiting}</span>
      <span />
    </div>
  );
}
