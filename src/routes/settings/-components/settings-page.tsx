import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

type PageProps = { title: string; description: string; actions?: ReactNode; children: ReactNode };

/** The frame of every settings page: a title, one sentence, then the content. */
export function SettingsPage({ title, description, actions, children }: PageProps) {
  return (
    <div className='mx-auto flex w-full max-w-[820px] flex-col gap-6 px-8 py-8'>
      <header className='flex items-start gap-4'>
        <div className='min-w-0 flex-1'>
          <h1 className='text-[22px] leading-7 font-semibold tracking-tight'>{title}</h1>
          <p className='mt-1 text-[13px] leading-5 text-foreground-muted'>{description}</p>
        </div>
        {actions}
      </header>
      {children}
    </div>
  );
}

/** A group of rows on one panel, like the design's settings cards. */
export function SettingsGroup({
  children,
  className,
  settingId
}: {
  children: ReactNode;
  className?: string;
  /** The anchor a search result scrolls to. */
  settingId?: string;
}) {
  return (
    <div
      data-setting-id={settingId}
      className={cn(
        'divide-y divide-white/6 overflow-hidden rounded-[14px] bg-white/[0.035] ring-1 ring-white/8',
        className
      )}
    >
      {children}
    </div>
  );
}

type RowProps = {
  title: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
  /** The anchor a search result scrolls to. It is an id in the settings registry. */
  settingId?: string;
};

export function SettingsRow({ title, hint, children, settingId }: RowProps) {
  return (
    <div data-setting-id={settingId} className='flex items-center gap-4 px-4 py-3'>
      <div className='min-w-0 flex-1'>
        <p className='text-[13px] font-medium'>{title}</p>
        {hint && <p className='mt-0.5 text-xs leading-4 text-foreground-subtle'>{hint}</p>}
      </div>
      {children}
    </div>
  );
}
