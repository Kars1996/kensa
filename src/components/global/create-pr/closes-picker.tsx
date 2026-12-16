import { useState } from 'react';

import { FaPlus, FaTimes } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { PR_COPY } from '@/constants';

import { PrPillPicker } from './pill-picker';

const copy = PR_COPY.dialog;

/** GitHub and GitLab close an issue from a `Closes #n` line. This adds the numbers. */
export function ClosesPicker({
  numbers,
  onChange
}: {
  numbers: number[];
  onChange: (numbers: number[]) => void;
}) {
  const [text, setText] = useState('');
  const add = (close: () => void) => {
    const value = Number(text.replace(/\D/g, ''));
    if (value > 0 && !numbers.includes(value)) onChange([...numbers, value]);
    setText('');
    close();
  };
  return (
    <div className='flex flex-wrap items-center gap-1.5'>
      {numbers.map((number) => (
        <span
          key={number}
          className='inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-surface-1 pr-1 pl-2.5 text-[13px] ring-1 ring-line'
        >
          <span className='text-foreground-subtle'>{copy.closes}</span>
          <span className='font-mono'>#{number}</span>
          <button
            type='button'
            aria-label={`Remove #${number}`}
            onClick={() => onChange(numbers.filter((item) => item !== number))}
            className='grid size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground'
          >
            <FaTimes size={9} />
          </button>
        </span>
      ))}
      <PrPillPicker
        label={copy.closes}
        width='w-64'
        trigger={
          <>
            <FaPlus size={9} />
            {numbers.length === 0 ? `${copy.closes} #…` : null}
          </>
        }
      >
        {(close) => (
          <div className='flex flex-col gap-2 p-2.5'>
            <div className='flex gap-2'>
              <Input
                autoFocus
                value={text}
                inputMode='numeric'
                placeholder={copy.closesPlaceholder}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    event.stopPropagation();
                    add(close);
                  }
                }}
              />
              <Button size='sm' onClick={() => add(close)}>
                {copy.closesAdd}
              </Button>
            </div>
            <p className='field-hint'>{copy.closesHint}</p>
          </div>
        )}
      </PrPillPicker>
    </div>
  );
}
