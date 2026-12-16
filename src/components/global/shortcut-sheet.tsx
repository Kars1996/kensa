import { type ReactNode } from 'react';

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useShortcuts } from '@/lib/shortcuts';

import { COPY } from '@/constants';

/** Every shortcut, opened with ?. */
export function ShortcutSheet({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const names = COPY.commandMenu.shortcutNames;
  const { label } = useShortcuts();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{COPY.commandMenu.shortcutSheet}</DialogTitle>
        </DialogHeader>
        <ul className='flex flex-col divide-y divide-line-subtle'>
          {(Object.keys(names) as Array<keyof typeof names>)
            .filter((id) => id !== 'devToolbar' || import.meta.env.DEV)
            .map((id) => (
              <li key={id} className='flex items-center gap-3 py-2 text-[13px]'>
                <span className='flex-1'>{names[id]}</span>
                <kbd className='rounded bg-surface-3 px-1.5 py-0.5 font-sans text-xs text-foreground-muted'>
                  {label(id)}
                </kbd>
              </li>
            ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className='mr-1 inline-grid h-[18px] min-w-[18px] place-items-center rounded bg-surface-3 px-1 font-sans text-[11px] text-foreground-muted'>
      {children}
    </kbd>
  );
}
