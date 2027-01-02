import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

type Props = {
  title: string;
  /** Small text next to the title. */
  meta?: string;
  /** Anything that goes at the right of the header: a count, a pill, a button. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** `plain` has no surface: a small heading over the content. Use it for text, and cards for data. */
  variant?: 'card' | 'plain';
};

/** A section of a page. A card for blocks of data, plain for text that reads better on the page. */
export function Card({
  title,
  meta,
  action,
  children,
  className,
  bodyClassName,
  variant = 'card'
}: Props) {
  if (variant === 'plain') {
    return (
      <section className={cn('flex-none', className)}>
        <div className='mb-2 flex h-7 items-center gap-2'>
          <h2 className='text-xs font-medium text-foreground-subtle'>{title}</h2>
          {meta && <span className='text-xs text-foreground-subtle'>{meta}</span>}
          <span className='flex-1' />
          {action}
        </div>
        <div className={bodyClassName}>{children}</div>
      </section>
    );
  }
  return (
    <section
      className={cn(
        'flex-none overflow-hidden rounded-[14px] bg-surface-1 ring-1 ring-line',
        className
      )}
    >
      <div className='@container/card flex h-11 items-center gap-2 px-4 edge-b'>
        <h2 className='text-[13.5px] font-semibold whitespace-nowrap'>{title}</h2>
        {meta && (
          <span className='text-xs whitespace-nowrap text-foreground-subtle @max-[18rem]/card:hidden'>
            {meta}
          </span>
        )}
        <span className='flex-1' />
        {action}
      </div>
      <div className={bodyClassName ?? 'p-4'}>{children}</div>
    </section>
  );
}
