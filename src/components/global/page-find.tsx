import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useHotkeys } from 'react-hotkeys-hook';
import { FaChevronDown, FaChevronUp, FaTimes } from 'react-icons/fa';

import { compileFind, type FindOptions } from '@/components/diff/find-index';
import { IconButton } from '@/components/global/icon-button';
import { useDebounced } from '@/hooks/use-debounced';
import { clearPageFind, findPageRanges, paintPageFind } from '@/lib/page-find';
import { useShortcuts } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const copy = COPY.diffFind;
const pageCopy = COPY.pageFind;

type Toggle = 'matchCase' | 'wholeWord' | 'regex';
const TOGGLES: Array<{ id: Toggle; glyph: string; label: string }> = [
  { id: 'matchCase', glyph: 'Aa', label: copy.matchCase },
  { id: 'wholeWord', glyph: 'ab', label: copy.wholeWord },
  { id: 'regex', glyph: '.*', label: copy.regex }
];

const NOTHING = { ranges: [] as Range[], capped: false };

const rootOf = () => document.querySelector<HTMLElement>('[data-slot="sidebar-inset"]');

/**
 * Find on any page. It reads the text on screen and paints the matches with the CSS highlight
 * API. A diff has its own find, so this one stays out of the way while a diff is on screen.
 * Rows that a list has not drawn yet cannot be found.
 */
export function PageFind() {
  const { keys } = useShortcuts();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState({ matchCase: false, wholeWord: false, regex: false });
  const [position, setPosition] = useState(0);
  const [version, setVersion] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const debounced = useDebounced(query, 120);

  const pattern = useMemo(() => {
    const find: FindOptions = { query: debounced, ...options };
    return compileFind(find);
  }, [debounced, options]);
  const invalid = debounced !== '' && pattern === null;

  const show = useCallback(() => {
    // A diff on screen has its own find bar.
    if (document.querySelector('[data-diff-find]')) return;
    setOpen(true);
    window.setTimeout(() => {
      input.current?.focus();
      input.current?.select();
    }, 0);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    clearPageFind();
  }, []);
  useHotkeys(keys('findInDiff'), show, { preventDefault: false, enableOnFormTags: true }, [show]);

  // Read the page again when the query changes and when the page changes under the bar.
  useEffect(() => {
    if (!open) return;
    const root = rootOf();
    if (!root) return;
    let timer = 0;
    const observer = new MutationObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setVersion((value) => value + 1), 250);
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [open]);

  // Read the text on screen again when the query or the page changes. `version` marks the change.
  const { ranges, capped } = useMemo(() => {
    const root = open ? rootOf() : null;
    if (!root || !pattern) return NOTHING;
    return findPageRanges(root, pattern);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pattern, version]);
  const at = Math.min(position, Math.max(ranges.length - 1, 0));

  const current = ranges[at] ?? null;
  useEffect(() => {
    if (!open) return;
    paintPageFind(ranges, current);
  }, [open, ranges, current]);
  useEffect(() => () => clearPageFind(), []);

  // Bring the current match into view when the user steps or types, not when the page refreshes.
  const reveal = useRef(0);
  useEffect(() => {
    if (!current || reveal.current === at + ranges.length * 1e6) return;
    reveal.current = at + ranges.length * 1e6;
    current.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'auto' });
  }, [current, at, ranges.length]);

  const step = useCallback(
    (by: 1 | -1) => {
      if (ranges.length === 0) return;
      setPosition((old) => (Math.min(old, ranges.length - 1) + by + ranges.length) % ranges.length);
    },
    [ranges.length]
  );
  useHotkeys(
    'f3, mod+g',
    () => step(1),
    { enabled: open, preventDefault: true, enableOnFormTags: true },
    [step]
  );
  useHotkeys(
    'shift+f3, mod+shift+g',
    () => step(-1),
    { enabled: open, preventDefault: true, enableOnFormTags: true },
    [step]
  );

  if (!open) return null;
  const status = invalid
    ? copy.invalid
    : debounced === ''
      ? ''
      : ranges.length === 0
        ? copy.none
        : copy.position(at + 1, ranges.length, capped);
  return (
    <div
      role='search'
      aria-label={pageCopy.label}
      onKeyDown={(event) => event.key === 'Escape' && close()}
      className='fixed top-12 right-4 z-50 flex items-center gap-1.5 rounded-xl bg-card p-1.5 shadow-xl ring-1 ring-line-strong'
    >
      <input
        ref={input}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setPosition(0);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          step(event.shiftKey ? -1 : 1);
        }}
        placeholder={pageCopy.placeholder}
        aria-label={pageCopy.placeholder}
        aria-invalid={invalid}
        spellCheck={false}
        autoComplete='off'
        className={cn(
          'h-7 w-52 rounded-lg bg-well px-2 text-[13px] ring-1 ring-line outline-none',
          'placeholder:text-foreground-subtle focus:ring-ring/60',
          invalid && 'text-negative'
        )}
      />
      {TOGGLES.map((toggle) => (
        <IconButton
          key={toggle.id}
          label={toggle.label}
          aria-pressed={options[toggle.id]}
          active={options[toggle.id]}
          onClick={() => setOptions((old) => ({ ...old, [toggle.id]: !old[toggle.id] }))}
          className='font-mono text-[11px] font-medium'
        >
          {toggle.glyph}
        </IconButton>
      ))}
      <span
        aria-live='polite'
        className={cn(
          'min-w-[68px] text-center text-xs tabular-nums',
          invalid || (debounced !== '' && ranges.length === 0)
            ? 'text-negative'
            : 'text-foreground-muted'
        )}
      >
        {status}
      </span>
      <IconButton label={copy.previous} disabled={ranges.length === 0} onClick={() => step(-1)}>
        <FaChevronUp size={11} />
      </IconButton>
      <IconButton label={copy.next} disabled={ranges.length === 0} onClick={() => step(1)}>
        <FaChevronDown size={11} />
      </IconButton>
      <IconButton label={copy.close} onClick={close}>
        <FaTimes size={12} />
      </IconButton>
    </div>
  );
}
