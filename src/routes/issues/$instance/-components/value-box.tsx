import { useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { COPY } from '@/constants';

/** The button a property shows its value in. */
export const VALUE =
  'flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] transition-colors outline-none hover:bg-white/6 focus-visible:ring-2 focus-visible:ring-ring/60 data-popup-open:bg-white/8 motion-reduce:transition-none';

type Props = {
  /** Names the box for screen readers. */
  label: string;
  /** What is in the box when it opens. Empty when the property has no value. */
  value: string;
  placeholder: string;
  clearLabel: string;
  numeric?: boolean;
  /** Empty text clears the value. */
  onSave: (text: string) => void;
  /** What the button shows. */
  children: ReactNode;
};

/** A property that is typed. A click opens a small box for it. */
export function ValueBox({
  label,
  value,
  placeholder,
  clearLabel,
  numeric,
  onSave,
  children
}: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const save = (text: string) => {
    setOpen(false);
    if (text.trim() !== value) onSave(text.trim());
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setDraft(value);
      }}
    >
      <PopoverTrigger aria-label={label} className={VALUE}>
        {children}
      </PopoverTrigger>
      <PopoverContent align='start' className='flex w-56 flex-col gap-2 p-2'>
        <Input
          autoFocus
          inputMode={numeric ? 'decimal' : undefined}
          aria-label={label}
          placeholder={placeholder}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save(draft);
          }}
          className='h-8'
        />
        <div className='flex justify-end gap-1.5'>
          {value !== '' && (
            <Button variant='ghost' size='sm' onClick={() => save('')}>
              {clearLabel}
            </Button>
          )}
          <Button size='sm' onClick={() => save(draft)}>
            {COPY.issues.detail.save}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
