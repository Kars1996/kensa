import { useState, type ReactNode } from 'react';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export type PillPickerProps = {
  label: string;
  trigger: ReactNode;
  /** The look of the pill. Each dialog has its own. */
  className: string;
  width?: string;
  children: (close: () => void) => ReactNode;
};

/** A pill that opens a popover. The content is built only while the popover is open. */
export function PillPicker({
  label,
  trigger,
  className,
  width = 'w-64',
  children
}: PillPickerProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger aria-label={label} className={className}>
        {trigger}
      </PopoverTrigger>
      <PopoverContent align='start' className={cn(width, 'gap-0 p-0')}>
        {open && children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}
