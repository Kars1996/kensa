import { useState } from 'react';

import { FaCheck } from 'react-icons/fa';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { GENERAL, scopeId, type Scope, type ScopeRef } from '@/lib/personal-model';
import { cn } from '@/lib/utils';

import { PERSONAL_COPY } from '@/constants';

import { ScopeChip } from './chips';

const copy = PERSONAL_COPY;

/** Chooses which place a new item is kept on: where you are, a related place, or General. */
export function ScopePicker({
  target,
  refs,
  onPick,
  hereFirst = true,
  className
}: {
  target: Scope;
  refs: ScopeRef[];
  onPick: (scope: Scope) => void;
  /** The first place is the one being viewed, and says so. Off on a page that has no place. */
  hereFirst?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const options: Scope[] = [...refs.map(({ kind, key }) => ({ kind, key })), GENERAL];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={copy.card.moveTo}
        data-tip={copy.place.picker.title}
        className={cn(
          'flex h-6 shrink-0 items-center rounded-md px-0.5 outline-none transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring/60',
          className
        )}
      >
        <ScopeChip scope={target} />
      </PopoverTrigger>
      <PopoverContent align='end' className='w-60 gap-0.5 p-1.5'>
        <p className='px-1.5 pt-0.5 pb-1 text-[11px] font-medium text-foreground-subtle'>
          {copy.place.picker.title}
        </p>
        {options.map((scope, index) => {
          const chosen = scopeId(scope) === scopeId(target);
          return (
            <button
              key={scopeId(scope)}
              type='button'
              onClick={() => {
                onPick(scope);
                setOpen(false);
              }}
              className='flex h-8 items-center gap-2 rounded-md px-1.5 text-left text-[13px] transition-colors hover:bg-surface-2'
            >
              <span className='grid w-3 place-items-center text-foreground'>
                {chosen && <FaCheck size={9} />}
              </span>
              <span className='min-w-0 flex-1 truncate'>
                {scope.kind === 'general'
                  ? copy.place.picker.general
                  : index === 0 && hereFirst
                    ? copy.place.here[scope.kind]
                    : copy.place.related[scope.kind]}
              </span>
              <ScopeChip scope={scope} />
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
