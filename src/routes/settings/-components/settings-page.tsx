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

/**
 * A group of rows on one panel, like the design's settings cards. A `title` puts a small heading
 * above the panel and a `description` a line under it, so a long page reads in sections.
 */
export function SettingsGroup({
  children,
  className,
  settingId,
  title,
  description
}: {
  children: ReactNode;
  className?: string;
  /** The anchor a search result scrolls to. */
  settingId?: string;
  title?: string;
  description?: string;
}) {
  const panel = (
    <div
      data-setting-id={settingId}
      className={cn(
        'surface-card divide-y divide-line-subtle overflow-hidden rounded-[14px]',
        className
      )}
    >
      {children}
    </div>
  );
  if (!title) return panel;
  return (
    <section className='flex flex-col gap-2'>
      <div className='px-1'>
        <h2 className='text-xs font-medium text-foreground-subtle'>{title}</h2>
        {description && <p className='mt-0.5 text-xs text-foreground-subtle'>{description}</p>}
      </div>
      {panel}
    </section>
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
      {children && (
        <div className='flex shrink-0 items-center justify-end gap-2 [&_[data-slot=select-trigger]]:min-w-44'>
          {children}
        </div>
      )}
    </div>
  );
}
