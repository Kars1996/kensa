import { useState } from 'react';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { FaTimes } from 'react-icons/fa';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Issue } from '@/lib/bindings.gen';

import { COPY } from '@/constants';

import { IssuePickerContent } from './issue-picker';

const KINDS = ['status', 'assignee', 'priority', 'labels'] as const;

/** The bar that rises from the bottom while issues are selected: one change for all of them. */
export function SelectionBar({
  issues,
  onClear,
  onDelete
}: {
  issues: Issue[];
  onClear: () => void;
  onDelete: () => void;
}) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState<(typeof KINDS)[number] | null>(null);
  return (
    <AnimatePresence>
      {issues.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: reduce ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
          role='toolbar'
          aria-label={COPY.issues.selected(issues.length)}
          className='absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-2xl bg-popover p-1.5 pl-3.5 shadow-lg ring-1 ring-white/10'
        >
          <span className='mr-2 text-[13px] font-medium tabular-nums'>
            {COPY.issues.selected(issues.length)}
          </span>
          {KINDS.map((kind) => (
            <Popover
              key={kind}
              open={open === kind}
              onOpenChange={(next) => setOpen(next ? kind : null)}
            >
              <PopoverTrigger className='inline-flex h-8 items-center rounded-lg px-2.5 text-[13px] text-foreground-muted transition-colors outline-none hover:bg-white/8 hover:text-foreground data-popup-open:bg-white/8 data-popup-open:text-foreground'>
                {COPY.issues.bulk[kind]}
              </PopoverTrigger>
              <PopoverContent side='top' align='center' className='w-64 gap-0 p-0'>
                <IssuePickerContent kind={kind} targets={issues} onClose={() => setOpen(null)} />
              </PopoverContent>
            </Popover>
          ))}
          <button
            type='button'
            onClick={onDelete}
            className='inline-flex h-8 items-center rounded-lg px-2.5 text-[13px] text-negative transition-colors outline-none hover:bg-white/8 focus-visible:ring-2 focus-visible:ring-ring/60'
          >
            {COPY.issues.row.delete.replace('…', '')}
          </button>
          <button
            type='button'
            aria-label={COPY.issues.clearSelection}
            data-tip={COPY.issues.clearSelection}
            onClick={onClear}
            className='ml-1 grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/8 hover:text-foreground'
          >
            <FaTimes size={11} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
