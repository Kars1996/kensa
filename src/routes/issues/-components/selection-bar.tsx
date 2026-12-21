import { useState } from 'react';

import {
  SELECTION_ACTION_CLASS,
  SelectionAction,
  SelectionBar
} from '@/components/global/selection-bar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Issue } from '@/lib/bindings.gen';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { IssuePickerContent } from './issue-picker';

const KINDS = ['status', 'assignee', 'priority', 'labels', 'kind'] as const;

/** The bar for selected issues: one change for all of them. */
export function IssueSelectionBar({
  issues,
  onClear,
  onDelete
}: {
  issues: Issue[];
  onClear: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState<(typeof KINDS)[number] | null>(null);
  return (
    <SelectionBar count={issues.length} onClear={onClear}>
      {KINDS.map((kind) => (
        <Popover
          key={kind}
          open={open === kind}
          onOpenChange={(next) => setOpen(next ? kind : null)}
        >
          <PopoverTrigger
            className={cn(
              SELECTION_ACTION_CLASS,
              'data-popup-open:bg-surface-2 data-popup-open:text-foreground'
            )}
          >
            {COPY.issues.bulk[kind]}
          </PopoverTrigger>
          <PopoverContent side='top' align='center' className='w-64 gap-0 p-0'>
            <IssuePickerContent kind={kind} targets={issues} onClose={() => setOpen(null)} />
          </PopoverContent>
        </Popover>
      ))}
      <SelectionAction
        label={COPY.issues.row.delete.replace('…', '')}
        onClick={onDelete}
        destructive
      />
    </SelectionBar>
  );
}
