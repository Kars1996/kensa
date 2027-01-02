import type { ReactNode } from 'react';

/** One property of the sidebar: its name and the button or text that shows its value. */
export function PropertyRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className='flex min-h-8 shrink-0 items-start gap-1'>
      <span className='w-[72px] shrink-0 py-1.5 pl-2 text-xs text-foreground-subtle'>{label}</span>
      {children}
    </div>
  );
}
