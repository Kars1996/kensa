import { useRef } from 'react';

import { cn } from '@/lib/utils';

type Props = {
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  label: string;
  className?: string;
};

/** A plain monospace editor with line numbers. It has no syntax colours and adds no dependency. */
export function ResultEditor({ value, onChange, readOnly, label, className }: Props) {
  const gutter = useRef<HTMLPreElement>(null);
  const count = Math.max(1, value.split('\n').length);
  const numbers = Array.from({ length: count }, (_, index) => index + 1).join('\n');
  return (
    <div
      className={cn(
        'flex min-h-0 overflow-hidden rounded-[10px] bg-well font-mono text-[12.5px] leading-5 ring-1 ring-line-subtle focus-within:ring-2 focus-within:ring-ring/60',
        className
      )}
    >
      <pre
        ref={gutter}
        aria-hidden
        className='shrink-0 overflow-hidden border-r border-line-subtle bg-surface-1 px-3 py-2 text-right text-foreground-subtle tabular-nums select-none'
      >
        {numbers}
      </pre>
      <textarea
        aria-label={label}
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        wrap='off'
        onChange={(event) => onChange?.(event.target.value)}
        onScroll={(event) => {
          if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop;
        }}
        className='min-h-0 min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-foreground outline-none'
      />
    </div>
  );
}
