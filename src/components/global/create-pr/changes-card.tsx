import { useState } from 'react';

import { FaChevronDown } from 'react-icons/fa';

import type { BranchRange } from '@/lib/bindings.gen';
import { cn } from '@/lib/utils';

import { PR_COPY } from '@/constants';

const copy = PR_COPY.dialog;

/** The commits and files the request would hold, read from the clone. */
export function ChangesCard({
  range,
  pending
}: {
  range: BranchRange | undefined;
  pending: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const commits = range?.commits ?? [];
  const files = range?.files ?? [];
  const added = files.reduce((sum, file) => sum + file.added, 0);
  const removed = files.reduce((sum, file) => sum + file.removed, 0);
  return (
    <div className='rounded-[14px] bg-surface-1 ring-1 ring-line'>
      <button
        type='button'
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className='flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-[13px] outline-none'
      >
        <span className='font-medium'>{copy.changes}</span>
        {range && range.base !== null && (
          <span className='text-foreground-muted'>
            {copy.commits(commits.length)} · {copy.files(files.length)}
            {files.length > 0 && (
              <>
                {' · '}
                <span className='text-positive'>+{added}</span>{' '}
                <span className='text-negative'>−{removed}</span>
              </>
            )}
          </span>
        )}
        {pending && <span className='text-foreground-subtle'>…</span>}
        <FaChevronDown
          size={9}
          className={cn(
            'ml-auto text-foreground-subtle transition-transform',
            open && 'rotate-180'
          )}
        />
      </button>
      {open && (
        <div className='flex flex-col gap-3 border-t border-line-subtle px-3.5 py-3'>
          {range?.base === null && <p className='text-xs text-foreground-muted'>{copy.noBase}</p>}
          {range && range.base !== null && commits.length === 0 && (
            <p className='text-xs text-foreground-muted'>{copy.noCommits}</p>
          )}
          {commits.length > 0 && (
            <ul className='flex flex-col gap-1'>
              {commits.slice(0, all ? undefined : 6).map((commit) => (
                <li key={commit.sha} className='flex items-baseline gap-2 text-[13px]'>
                  <span className='font-mono text-xs text-foreground-subtle'>
                    {commit.shortSha}
                  </span>
                  <span className='truncate'>{commit.summary}</span>
                </li>
              ))}
            </ul>
          )}
          {files.length > 0 && (
            <ul className='flex flex-col gap-0.5'>
              {files.slice(0, all ? undefined : 8).map((file) => (
                <li key={file.path} className='flex items-baseline gap-2 text-xs'>
                  <span className='min-w-0 flex-1 truncate font-mono text-foreground-muted'>
                    {file.path}
                  </span>
                  {file.binary ? (
                    <span className='text-foreground-subtle'>{copy.binary}</span>
                  ) : (
                    <>
                      <span className='text-positive'>+{file.added}</span>
                      <span className='text-negative'>−{file.removed}</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {(commits.length > 6 || files.length > 8) && (
            <button
              type='button'
              onClick={() => setAll(!all)}
              className='self-start text-xs text-foreground-muted hover:text-foreground'
            >
              {all ? '−' : '+'} {all ? 'Show less' : 'Show all'}
            </button>
          )}
          <p className='text-xs text-foreground-subtle'>
            {copy.previewSource}
            {range?.truncated ? ` ${copy.previewTruncated}` : ''}
          </p>
        </div>
      )}
    </div>
  );
}
