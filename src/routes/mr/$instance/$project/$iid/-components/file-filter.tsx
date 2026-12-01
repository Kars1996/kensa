import { useRef, useState } from 'react';

import { Link } from '@tanstack/react-router';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  FaBoxOpen,
  FaFlask,
  FaImage,
  FaMagic,
  FaPlus,
  FaRegComment,
  FaRegEye,
  FaRegFlag,
  FaSearch,
  FaTimes
} from 'react-icons/fa';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

export type FileFilter =
  | 'all'
  | 'flagged'
  | 'unviewed'
  | 'threads'
  | 'tests'
  | 'dependencies'
  | 'generated'
  | 'binaries';

type Props = {
  query: string;
  onQuery: (query: string) => void;
  filter: FileFilter;
  onFilter: (filter: FileFilter) => void;
  counts: Record<FileFilter, number>;
  /** The glob patterns of each category, to show beside its name. */
  patterns: Partial<Record<FileFilter, string[]>>;
};

const copy = COPY.mr.fileMenu;

type QuickId = 'dependencies' | 'unviewed' | 'threads' | 'flagged';
const QUICK: Array<{ id: QuickId; icon: React.ReactNode }> = [
  { id: 'dependencies', icon: <FaBoxOpen size={13} /> },
  { id: 'unviewed', icon: <FaRegEye size={13} /> },
  { id: 'threads', icon: <FaRegComment size={13} /> },
  { id: 'flagged', icon: <FaRegFlag size={13} /> }
];
const CATEGORIES: Array<{ id: FileFilter; icon: React.ReactNode }> = [
  { id: 'tests', icon: <FaFlask size={13} /> },
  { id: 'dependencies', icon: <FaBoxOpen size={13} /> },
  { id: 'generated', icon: <FaMagic size={13} /> },
  { id: 'binaries', icon: <FaImage size={13} /> }
];

/** The search box above the file list. Focusing it opens the quick filters and the categories. */
export function FileFilterMenu({ query, onQuery, filter, onFilter, counts, patterns }: Props) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useHotkeys('f', () => input.current?.focus(), { preventDefault: true });
  const choose = (next: FileFilter) => {
    onFilter(filter === next ? 'all' : next);
    setOpen(false);
  };
  return (
    <div className='flex flex-col gap-1.5 px-3 pb-2.5'>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          nativeButton={false}
          render={
            <div
              className={cn(
                'flex h-9 items-center gap-2 rounded-[10px] bg-surface-1 px-2.5 ring-1 ring-line transition-shadow',
                open && 'ring-ring/60'
              )}
            />
          }
        >
          <FaSearch size={12} className='shrink-0 text-foreground-subtle' />
          <input
            ref={input}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            onFocus={() => setOpen(true)}
            placeholder={copy.placeholder}
            aria-label={copy.placeholder}
            className='min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-foreground-subtle'
          />
          {query ? (
            <button
              type='button'
              aria-label={copy.clear}
              onClick={() => onQuery('')}
              className='grid size-5 place-items-center rounded text-foreground-subtle hover:text-foreground'
            >
              <FaTimes size={10} />
            </button>
          ) : (
            <kbd className='grid h-5 min-w-5 place-items-center rounded bg-surface-3 px-1 font-sans text-[11px] text-foreground-muted'>
              F
            </kbd>
          )}
        </PopoverTrigger>
        <PopoverContent
          align='start'
          sideOffset={6}
          initialFocus={false}
          className='w-[340px] gap-0 rounded-xl p-0'
        >
          <p className='px-4 pt-3 pb-1.5 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
            {copy.quick}
          </p>
          <ul className='px-2 pb-2'>
            {QUICK.map(({ id, icon }) => (
              <li key={id}>
                <button
                  type='button'
                  onClick={() => choose(id)}
                  className={cn(
                    'flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[13.5px] transition-colors hover:bg-surface-2',
                    filter === id && 'bg-surface-2'
                  )}
                >
                  <span className='text-foreground-subtle'>{icon}</span>
                  <span className='flex-1'>{copy.quickNames[id]}</span>
                  <span className='text-xs text-foreground-subtle tabular-nums'>
                    {copy.files(counts[id])}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className='h-px bg-surface-2' />
          <p className='px-4 pt-3 pb-1.5 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
            {copy.categories}
          </p>
          <ul className='px-2 pb-2'>
            {CATEGORIES.map(({ id, icon }) => (
              <li key={id}>
                <button
                  type='button'
                  onClick={() => choose(id)}
                  className={cn(
                    'flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[13.5px] transition-colors hover:bg-surface-2',
                    filter === id && 'bg-surface-2'
                  )}
                >
                  <span className='text-foreground-subtle'>{icon}</span>
                  <span className='flex-1'>{COPY.mr.fileFilters[id]}</span>
                  <span className='max-w-[150px] truncate font-mono text-[11.5px] text-foreground-subtle'>
                    {(patterns[id] ?? []).slice(0, 3).join(' ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className='h-px bg-surface-2' />
          <Link
            to='/settings/categories'
            onClick={() => setOpen(false)}
            className='flex h-11 items-center gap-3 px-4 text-[13.5px] text-foreground-muted transition-colors hover:text-foreground'
          >
            <FaPlus size={11} />
            {copy.newCategory}
          </Link>
        </PopoverContent>
      </Popover>
      {filter !== 'all' && (
        <button
          type='button'
          onClick={() => onFilter('all')}
          className='inline-flex h-6 w-fit items-center gap-1.5 rounded-md bg-info/14 pr-1.5 pl-2 text-[11.5px] text-[#9CC3FA]'
        >
          {copy.quickNames[filter as keyof typeof copy.quickNames] ?? COPY.mr.fileFilters[filter]}
          <FaTimes size={9} />
        </button>
      )}
    </div>
  );
}
