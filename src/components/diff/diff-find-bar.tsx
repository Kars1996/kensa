import { useEffect, useRef } from 'react';

import { FaChevronDown, FaChevronUp, FaTimes } from 'react-icons/fa';

import { IconButton } from '@/components/global/icon-button';
import { Segmented } from '@/components/global/segmented';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import type { FindOptions } from './find-index';
import type { FindScope } from './use-diff-find';

const copy = COPY.diffFind;

type Toggle = 'matchCase' | 'wholeWord' | 'regex';
const TOGGLES: Array<{ id: Toggle; glyph: string; label: string }> = [
  { id: 'matchCase', glyph: 'Aa', label: copy.matchCase },
  { id: 'wholeWord', glyph: 'ab', label: copy.wholeWord },
  { id: 'regex', glyph: '.*', label: copy.regex }
];

type Props = {
  query: string;
  options: FindOptions;
  scope: FindScope;
  count: number;
  position: number;
  capped: boolean;
  invalid: boolean;
  onQuery: (value: string) => void;
  onToggle: (key: Toggle) => void;
  onScope: (scope: FindScope) => void;
  onStep: (by: 1 | -1) => void;
  onClose: () => void;
};

/** The find bar that floats at the top right of a diff. */
export function DiffFindBar({
  query,
  options,
  scope,
  count,
  position,
  capped,
  invalid,
  onQuery,
  onToggle,
  onScope,
  onStep,
  onClose
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  // Focus the box when the bar opens. A second press of the shortcut selects the text again.
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const status = invalid
    ? copy.invalid
    : query === ''
      ? ''
      : count === 0
        ? copy.none
        : copy.position(position + 1, count, capped);
  return (
    <div
      role='search'
      aria-label={copy.label}
      className='pointer-events-auto flex items-center gap-1.5 rounded-xl bg-card p-1.5 shadow-xl ring-1 ring-line-strong'
    >
      <input
        ref={input}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onStep(event.shiftKey ? -1 : 1);
          }
        }}
        placeholder={copy.placeholder}
        aria-label={copy.placeholder}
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
          onClick={() => onToggle(toggle.id)}
          className='font-mono text-[11px] font-medium'
        >
          {toggle.glyph}
        </IconButton>
      ))}
      <span
        aria-live='polite'
        className={cn(
          'min-w-[68px] text-center text-xs tabular-nums',
          invalid || (query !== '' && count === 0) ? 'text-negative' : 'text-foreground-muted'
        )}
      >
        {status}
      </span>
      <IconButton label={copy.previous} disabled={count === 0} onClick={() => onStep(-1)}>
        <FaChevronUp size={11} />
      </IconButton>
      <IconButton label={copy.next} disabled={count === 0} onClick={() => onStep(1)}>
        <FaChevronDown size={11} />
      </IconButton>
      <Segmented
        value={scope}
        onChange={onScope}
        options={[
          { value: 'all', label: copy.allFiles },
          { value: 'file', label: copy.thisFile }
        ]}
      />
      <IconButton label={copy.close} onClick={onClose}>
        <FaTimes size={12} />
      </IconButton>
    </div>
  );
}
