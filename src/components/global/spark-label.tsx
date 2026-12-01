import { FaMagic, FaTimes } from 'react-icons/fa';

import { cn } from '@/lib/utils';

/**
 * Marks anything a model wrote. It carries the spark and the model's name, and the user can dismiss
 * it. Generated text is never mixed in with what people wrote.
 */
export function SparkLabel({
  children,
  onDismiss,
  className
}: {
  children: React.ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 text-xs text-foreground-muted', className)}
    >
      <FaMagic size={11} style={{ color: '#E58AD0' }} />
      {children}
      {onDismiss && (
        <button
          type='button'
          onClick={onDismiss}
          aria-label='Dismiss'
          className='grid size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground'
        >
          <FaTimes size={9} />
        </button>
      )}
    </span>
  );
}
