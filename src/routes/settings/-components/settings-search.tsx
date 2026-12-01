import { useId, useMemo, useRef, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useHotkeys } from 'react-hotkeys-hook';
import { FaSearch, FaTimes } from 'react-icons/fa';

import {
  useOpenSetting,
  useOpenSettingsPage,
  useSettingEntries,
  useSettingsPages
} from '@/hooks/use-open-setting';
import { settingsQuery } from '@/lib/queries';
import type { SettingEntry } from '@/lib/settings-registry';
import { SETTINGS_PAGE_BY_ID } from '@/lib/settings-registry';
import { searchItems, splitByRanges, type Range } from '@/lib/settings-search';
import { describeValue, readEntry } from '@/lib/settings-values';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

/** A text with the parts that matched the search marked. */
export function Highlighted({ text, ranges }: { text: string; ranges: Range[] }) {
  if (ranges.length === 0) return <>{text}</>;
  return (
    <>
      {splitByRanges(text, ranges).map((part, index) =>
        part.mark ? (
          <mark key={index} className='rounded-[3px] bg-info/25 text-foreground'>
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        )
      )}
    </>
  );
}

/**
 * Find any setting by what it is called, what it does, or another name for it. `/` focuses it,
 * the arrow keys move, Enter goes to the setting, and Escape clears it.
 */
export function SettingsSearch({
  size = 'compact',
  className
}: {
  size?: 'compact' | 'large';
  className?: string;
}) {
  const copy = COPY.settings.search;
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const entries = useSettingEntries();
  const pages = useSettingsPages();
  const openSetting = useOpenSetting();
  const openPage = useOpenSettingsPage();
  const { data: saved } = useQuery(settingsQuery);

  useHotkeys('/', () => inputRef.current?.focus(), { preventDefault: true });

  const hits = useMemo(
    () =>
      searchItems(
        entries.map((entry) => ({
          id: entry.id,
          title: entry.title,
          hint: entry.hint,
          keywords: entry.keywords,
          page: SETTINGS_PAGE_BY_ID.get(entry.page)?.title,
          entry
        })),
        query,
        12
      ),
    [entries, query]
  );
  const searching = query.trim() !== '';
  const showList = open && searching;
  const current = Math.min(active, Math.max(hits.length - 1, 0));

  const go = (entry: SettingEntry) => {
    setQuery('');
    setOpen(false);
    openSetting(entry);
  };
  const reset = () => {
    setQuery('');
    setActive(0);
  };

  return (
    <div className={cn('relative', className)}>
      <div
        className={cn(
          'flex items-center gap-2 rounded-xl bg-surface-1 px-3 ring-1 ring-line transition-[box-shadow,background-color]',
          'focus-within:bg-surface-2 focus-within:ring-2 focus-within:ring-ring/60',
          size === 'large' ? 'h-11' : 'h-9'
        )}
      >
        <FaSearch size={size === 'large' ? 14 : 12} className='shrink-0 text-foreground-subtle' />
        <input
          ref={inputRef}
          value={query}
          role='combobox'
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete='list'
          aria-label={copy.label}
          aria-activedescendant={showList && hits[current] ? `${listId}-${current}` : undefined}
          placeholder={copy.placeholder}
          autoComplete='off'
          spellCheck={false}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && hits.length > 0) {
              event.preventDefault();
              setActive((current + 1) % hits.length);
            } else if (event.key === 'ArrowUp' && hits.length > 0) {
              event.preventDefault();
              setActive((current - 1 + hits.length) % hits.length);
            } else if (event.key === 'Enter' && hits[current]) {
              event.preventDefault();
              go(hits[current].item.entry);
            } else if (event.key === 'Escape') {
              event.preventDefault();
              if (query) reset();
              else inputRef.current?.blur();
            }
          }}
          className={cn(
            'min-w-0 flex-1 bg-transparent outline-none placeholder:text-foreground-subtle',
            size === 'large' ? 'text-[15px]' : 'text-[13px]'
          )}
        />
        {query ? (
          <button
            type='button'
            aria-label={copy.clear}
            // Keep the focus in the box, so a click does not close the list before it counts.
            onMouseDown={(event) => event.preventDefault()}
            onClick={reset}
            className='grid size-5 place-items-center rounded text-foreground-subtle hover:text-foreground'
          >
            <FaTimes size={11} />
          </button>
        ) : (
          <kbd className='rounded bg-surface-3 px-1.5 py-0.5 font-sans text-[11px] text-foreground-subtle'>
            /
          </kbd>
        )}
      </div>
      {showList && (
        <div
          // Pressing a result must not blur the box first, or the list closes before the click.
          onMouseDown={(event) => event.preventDefault()}
          className='absolute top-full right-0 left-0 z-50 mt-2 overflow-hidden rounded-[14px] bg-popover shadow-xl ring-1 ring-line-strong'
        >
          {hits.length === 0 ? (
            <div className='flex flex-col gap-3 p-4'>
              <div>
                <p className='text-[13px] font-medium'>{copy.empty}</p>
                <p className='mt-1 text-xs leading-5 text-foreground-subtle'>{copy.emptyHelp}</p>
              </div>
              <div className='flex flex-wrap gap-1.5'>
                {pages.map((page) => (
                  <button
                    key={page.id}
                    type='button'
                    onClick={() => {
                      reset();
                      openPage(page);
                    }}
                    className='rounded-lg bg-surface-2 px-2.5 py-1 text-xs text-foreground-muted transition-colors hover:bg-surface-3 hover:text-foreground'
                  >
                    {page.title}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <ul
                id={listId}
                role='listbox'
                aria-label={copy.resultsCount(hits.length)}
                className='max-h-[min(420px,60vh)] overflow-y-auto p-1.5'
              >
                {hits.map((hit, index) => {
                  const entry = hit.item.entry;
                  const control = entry.control;
                  const value =
                    control.kind === 'toggle' || control.kind === 'choice'
                      ? describeValue(entry, readEntry(saved, entry))
                      : '';
                  return (
                    <li
                      key={entry.id}
                      id={`${listId}-${index}`}
                      role='option'
                      aria-selected={index === current}
                      onMouseMove={() => setActive(index)}
                      onClick={() => go(entry)}
                      className={cn(
                        'flex cursor-default items-center gap-3 rounded-lg px-3 py-2',
                        index === current && 'bg-surface-2'
                      )}
                    >
                      <div className='min-w-0 flex-1'>
                        <p className='truncate text-[13px] font-medium'>
                          <Highlighted text={entry.title} ranges={hit.titleRanges} />
                        </p>
                        {entry.hint && (
                          <p className='truncate text-xs text-foreground-subtle'>
                            <Highlighted text={entry.hint} ranges={hit.hintRanges} />
                          </p>
                        )}
                      </div>
                      {value && (
                        <span className='shrink-0 rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-foreground-muted'>
                          {value}
                        </span>
                      )}
                      <span className='shrink-0 text-xs text-foreground-subtle'>
                        {copy.pageIn(SETTINGS_PAGE_BY_ID.get(entry.page)?.title ?? '')}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className='flex items-center gap-4 border-t border-line px-4 py-2 text-xs text-foreground-subtle'>
                <span>↑ ↓ {copy.move}</span>
                <span>↵ {copy.go}</span>
                <span className='ml-auto'>Esc {copy.clear}</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
