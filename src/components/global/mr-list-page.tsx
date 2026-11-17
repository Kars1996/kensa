import { useState, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { FaPlus } from 'react-icons/fa';

import { FilterChip } from '@/components/global/filter-chip';
import { mrParams, TableGroup, TableHeader } from '@/components/global/mr-table';
import type { MergeRequestRow } from '@/lib/ipc';
import { inboxQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

type Props = {
  title: string;
  pick: (row: MergeRequestRow) => boolean;
  /** Chips to show after the title of a row. */
  badgesFor?: (row: MergeRequestRow) => ReactNode;
};

const unique = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));

/**
 * A page of merge requests from the inbox, in the table of Review requests: filters on top,
 * then one collapsible band per repository, the longest-waiting request first in each.
 */
export function MrListPage({ title, pick, badgesFor }: Props) {
  const copy = COPY.inbox;
  const navigate = useNavigate();
  const { data: all = [] } = useQuery(inboxQuery);
  const [repositories, setRepositories] = useState<string[]>([]);
  const [authors, setAuthors] = useState<string[]>([]);
  const [conflictsOnly, setConflictsOnly] = useState(false);

  const source = all.filter(pick);
  const rows = source
    .filter(
      (row) =>
        (repositories.length === 0 || repositories.includes(row.projectPath)) &&
        (authors.length === 0 || authors.includes(row.author.name)) &&
        (!conflictsOnly || row.hasConflicts)
    )
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  const groups = unique(rows.map((row) => row.projectPath)).map((path) => ({
    title: path,
    rows: rows.filter((row) => row.projectPath === path)
  }));
  const open = (row: MergeRequestRow) =>
    void navigate({ to: '/mr/$instance/$project/$iid', params: mrParams(row) });

  return (
    <section className='flex min-h-0 flex-1 flex-col'>
      <div className='px-6 pt-5'>
        <div className='flex items-center gap-3'>
          <h1 className='text-[22px] leading-7 font-semibold tracking-[-0.015em]'>{title}</h1>
          <span className='text-sm text-foreground-subtle tabular-nums'>{source.length}</span>
        </div>
        {source.length > 0 && (
          <div className='mt-4 flex items-center gap-2'>
            <FilterChip
              label={copy.filters.repository}
              options={unique(source.map((row) => row.projectPath))}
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
                'inline-flex h-8 items-center gap-2 rounded-[10px] bg-[#1A1A19] pr-3 pl-2.5 text-[13.5px] text-foreground-muted shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] transition-colors hover:text-foreground',
                conflictsOnly && 'text-foreground'
              )}
            >
              <FaPlus size={10} className='text-foreground-subtle' />
              {copy.filters.conflictsOnly}
            </button>
          </div>
        )}
      </div>
      <TableHeader />
      <div className='flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-6 pb-6'>
        {rows.length === 0 ? (
          <p className='px-4 py-16 text-center text-[13px] text-foreground-subtle'>
            {copy.emptyTitle}
          </p>
        ) : (
          groups.map((group) => (
            <TableGroup
              key={group.title}
              title={group.title}
              rows={group.rows}
              onOpen={open}
              badgesFor={badgesFor}
            />
          ))
        )}
      </div>
    </section>
  );
}
