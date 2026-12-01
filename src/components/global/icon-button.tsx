import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

type Props = ComponentProps<'button'> & { active?: boolean; label: string };

export function IconButton({ active, label, className, children, ...props }: Props) {
  return (
    <button
      type='button'
      aria-label={label}
      data-tip={label}
      className={cn(
        'grid size-[26px] place-items-center rounded-lg text-foreground-subtle transition-colors',
        'hover:bg-surface-2 hover:text-foreground disabled:opacity-50 disabled:hover:bg-transparent',
        active && 'bg-surface-2 text-foreground',
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
