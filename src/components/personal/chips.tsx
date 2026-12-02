import { useState } from 'react';

import {
  FaCodeBranch,
  FaRegCalendarAlt,
  FaRegCircle,
  FaRegStickyNote,
  FaTimes
} from 'react-icons/fa';

import { Private } from '@/components/global/private';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  dateText,
  dueState,
  scopeLabel,
  splitDue,
  type DueState,
  type Scope
} from '@/lib/personal-model';
import { cn } from '@/lib/utils';

import { PERSONAL_COPY } from '@/constants';

const copy = PERSONAL_COPY;

const SCOPE_ICON = {
  request: FaCodeBranch,
  issue: FaRegCircle,
  branch: FaCodeBranch,
  general: FaRegStickyNote
} as const;

/** Says where an item was written: `!12`, `#456` or a branch. The place being viewed shows no chip. */
export function ScopeChip({
  scope,
  label,
  className
}: {
  scope: Scope;
  /** A fuller name than the key gives, such as the title that was saved with the item. */
  label?: string;
  className?: string;
}) {
  const Icon = SCOPE_ICON[scope.kind];
  const text = scope.kind === 'general' ? copy.place.chip.general : scopeLabel(scope);
  return (
    <span
      data-tip={label || copy.place.on(scope.kind, text)}
      className={cn(
        'inline-flex h-[18px] max-w-[160px] shrink-0 items-center gap-1 rounded-md bg-surface-2 px-1.5 text-[11px] text-foreground-muted',
        className
      )}
    >
      <Icon size={9} className='shrink-0' />
      <span className='truncate'>
        <Private kind={scope.kind === 'branch' ? 'branch' : 'title'}>{text}</Private>
      </span>
    </span>
  );
}

const DUE_TONE: Record<DueState, string> = {
  overdue: 'text-negative',
  today: 'text-warning',
  soon: 'text-foreground-muted',
  later: 'text-foreground-subtle'
};

/** The text of a due date: Today, Tomorrow, or a short date. */
export function dueText(due: string, now: Date = new Date()): string {
  const { day, time } = splitDue(due);
  const today = dateText(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  let name: string;
  if (day === today) name = copy.card.today;
  else if (day === dateText(tomorrow)) name = copy.card.tomorrow;
  else {
    const [year, month, date] = day.split('-').map(Number);
    name = new Date(year, month - 1, date).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: year === now.getFullYear() ? undefined : 'numeric'
    });
  }
  return time ? `${name} ${time}` : name;
}

const QUICK = [
  { label: copy.card.today, days: 0 },
  { label: copy.card.tomorrow, days: 1 },
  { label: copy.card.nextWeek, days: 7 }
];

/** The due date of a todo as a chip that opens a small picker. Without a date it is a quiet calendar button. */
export function DueButton({
  due,
  done,
  onChange,
  className
}: {
  due: string | null;
  done?: boolean;
  /** An empty text clears the date. */
  onChange: (due: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const parts = due ? splitDue(due) : { day: '', time: '' };
  const state = due ? dueState(due) : null;
  const set = (day: string, time: string) => onChange(day ? (time ? `${day}T${time}` : day) : '');
  const quick = (days: number) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    set(dateText(date), parts.time);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={due ? copy.card.due : copy.card.setDue}
        data-tip={due ? copy.card.due : copy.card.setDue}
        className={cn(
          'inline-flex h-[20px] shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] outline-none transition-colors',
          'hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring/60',
          due
            ? cn('bg-surface-1', done ? 'text-foreground-subtle' : state && DUE_TONE[state])
            : 'text-foreground-subtle opacity-0 group-hover/todo:opacity-100 group-focus-within/todo:opacity-100 data-popup-open:opacity-100',
          className
        )}
      >
        <FaRegCalendarAlt size={10} />
        {due && <span className='tabular-nums'>{dueText(due)}</span>}
      </PopoverTrigger>
      <PopoverContent align='end' className='w-56'>
        <div className='flex gap-1'>
          {QUICK.map((item) => (
            <button
              key={item.label}
              type='button'
              onClick={() => quick(item.days)}
              className='h-6 flex-1 rounded-md bg-surface-2 px-1.5 text-[11px] text-foreground-muted transition-colors hover:bg-surface-3 hover:text-foreground'
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className='flex gap-1.5'>
          <input
            type='date'
            aria-label={copy.card.due}
            value={parts.day}
            onChange={(event) => set(event.target.value, parts.time)}
            className='h-7 min-w-0 flex-1 rounded-md bg-surface-1 px-1.5 text-xs ring-1 ring-line outline-none focus-visible:ring-ring [color-scheme:dark]'
          />
          <input
            type='time'
            aria-label={copy.card.due}
            value={parts.time}
            disabled={!parts.day}
            onChange={(event) => set(parts.day, event.target.value)}
            className='h-7 w-[84px] rounded-md bg-surface-1 px-1.5 text-xs ring-1 ring-line outline-none focus-visible:ring-ring disabled:opacity-40 [color-scheme:dark]'
          />
        </div>
        {due && (
          <button
            type='button'
            onClick={() => {
              onChange('');
              setOpen(false);
            }}
            className='flex h-6 items-center gap-1.5 self-start rounded-md px-1.5 text-[11px] text-foreground-subtle transition-colors hover:bg-surface-2 hover:text-foreground'
          >
            <FaTimes size={9} />
            {copy.card.clearDue}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
