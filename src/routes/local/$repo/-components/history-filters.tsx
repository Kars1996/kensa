import { useEffect, useState, type ReactNode } from 'react';

import { FaFilter, FaTimes } from 'react-icons/fa';

import { Segmented } from '@/components/global/segmented';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { COPY } from '@/constants';

import {
  activeFields,
  withoutField,
  type FilterField,
  type FilterSearch
} from '../-lib/history-filter';

const copy = COPY.localRepo.history.filters;
const DEBOUNCE_MS = 250;

function chipLabel(search: FilterSearch, field: FilterField) {
  switch (field) {
    case 'query':
      return copy.chip.query(search.q ?? '');
    case 'author':
      return copy.chip.author(search.author ?? '');
    case 'path':
      return copy.chip.path(search.path ?? '');
    case 'since':
      return copy.chip.since(search.since ?? '');
    case 'until':
      return copy.chip.until(search.until ?? '');
    case 'scope':
      return copy.chip.scope;
  }
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className='flex flex-col gap-1'>
      <span className='text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
        {label}
      </span>
      {children}
    </label>
  );
}

const DATE_CLASS =
  'h-8 min-w-0 flex-1 rounded-lg bg-well px-2 text-[13px] ring-1 ring-line outline-none focus-visible:ring-ring [color-scheme:dark]';

type Props = {
  search: FilterSearch;
  onChange: (next: FilterSearch) => void;
  /** Buttons that sit after the filter button, such as Fetch. */
  children?: ReactNode;
};

/** The search box, the filter popover and the chips of what is filtered. */
export function HistoryFilters({ search, onChange, children }: Props) {
  const [text, setText] = useState(search.q ?? '');
  // The box follows the URL, so removing the chip clears the text.
  const [seenQuery, setSeenQuery] = useState(search.q);
  if (search.q !== seenQuery) {
    setSeenQuery(search.q);
    setText(search.q ?? '');
  }
  useEffect(() => {
    if (text.trim() === (search.q ?? '')) return;
    const timer = window.setTimeout(
      () => onChange({ ...search, q: text.trim() === '' ? undefined : text.trim() }),
      DEBOUNCE_MS
    );
    return () => window.clearTimeout(timer);
  }, [text, search, onChange]);

  const fields = activeFields(search);
  // The message has its own box, so its chip is only for the other fields.
  const chips = fields.filter((field) => field !== 'query');
  const set = (patch: Partial<FilterSearch>) => {
    const next = { ...search, ...patch };
    for (const key of Object.keys(next) as Array<keyof FilterSearch>) {
      if (next[key] === '' || next[key] === undefined) delete next[key];
    }
    onChange(next);
  };

  return (
    <div className='flex flex-col gap-2 px-3 pb-2'>
      <div className='flex items-center gap-2'>
        <Input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={COPY.localRepo.history.search}
          className='h-8 flex-1 text-[13px]'
        />
        <Popover>
          <PopoverTrigger
            aria-label={copy.title}
            data-tip={copy.title}
            className='relative grid size-8 shrink-0 place-items-center rounded-lg text-foreground-muted transition-colors outline-none hover:bg-surface-2 hover:text-foreground aria-expanded:bg-surface-3'
          >
            <FaFilter size={12} />
            {chips.length > 0 && (
              <span className='absolute -top-0.5 -right-0.5 grid min-w-3.5 place-items-center rounded-full bg-info px-1 text-[9px] leading-[14px] font-semibold text-white'>
                {chips.length}
              </span>
            )}
          </PopoverTrigger>
          <PopoverContent align='end' className='flex w-[300px] flex-col gap-3 p-3'>
            <p className='text-[13px] font-semibold'>{copy.title}</p>
            <Field label={copy.author}>
              <Input
                value={search.author ?? ''}
                onChange={(event) => set({ author: event.target.value })}
                placeholder={copy.authorPlaceholder}
              />
            </Field>
            <Field label={copy.path}>
              <Input
                value={search.path ?? ''}
                onChange={(event) => set({ path: event.target.value })}
                placeholder={copy.pathPlaceholder}
                className='font-mono'
              />
              <span className='text-xs text-foreground-subtle'>{copy.pathHint}</span>
            </Field>
            <div className='flex gap-2'>
              <Field label={copy.since}>
                <input
                  type='date'
                  value={search.since ?? ''}
                  max={search.until}
                  onChange={(event) => set({ since: event.target.value })}
                  className={DATE_CLASS}
                />
              </Field>
              <Field label={copy.until}>
                <input
                  type='date'
                  value={search.until ?? ''}
                  min={search.since}
                  onChange={(event) => set({ until: event.target.value })}
                  className={DATE_CLASS}
                />
              </Field>
            </div>
            <Field label={copy.scope}>
              <Segmented
                value={search.scope ?? 'all'}
                onChange={(value) => set({ scope: value === 'current' ? 'current' : undefined })}
                options={[
                  { value: 'all', label: copy.scopeAll },
                  { value: 'current', label: copy.scopeCurrent }
                ]}
              />
            </Field>
          </PopoverContent>
        </Popover>
        {children}
      </div>
      {fields.length > 0 && (
        <div className='flex flex-wrap items-center gap-1.5'>
          {chips.map((field) => {
            const label = chipLabel(search, field);
            return (
              <span
                key={field}
                className='inline-flex h-6 max-w-full items-center gap-1 rounded-md bg-surface-2 pr-1 pl-2 text-xs text-foreground-muted'
              >
                <span className='truncate'>{label}</span>
                <button
                  type='button'
                  aria-label={copy.remove(label)}
                  onClick={() => onChange(withoutField(search, field))}
                  className='grid size-4 shrink-0 place-items-center rounded text-foreground-subtle transition-colors hover:bg-surface-3 hover:text-foreground'
                >
                  <FaTimes size={9} />
                </button>
              </span>
            );
          })}
          <button
            type='button'
            onClick={() => {
              setText('');
              onChange({});
            }}
            className='h-6 rounded-md px-1.5 text-xs text-foreground-subtle transition-colors hover:text-foreground'
          >
            {copy.clear}
          </button>
        </div>
      )}
    </div>
  );
}
