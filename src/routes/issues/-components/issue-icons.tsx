import type { StatusCategory } from '@/lib/bindings.gen';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const STATUS_COLOR: Record<StatusCategory, string> = {
  backlog: 'text-foreground-subtle',
  todo: 'text-foreground-muted',
  started: 'text-warning',
  done: 'text-positive',
  canceled: 'text-foreground-subtle'
};

/** The circle in front of a status. Its shape says how far along the category is. */
export function StatusIcon({
  category,
  size = 14,
  className
}: {
  category: StatusCategory;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox='0 0 14 14'
      fill='none'
      aria-hidden
      className={cn('shrink-0', STATUS_COLOR[category], className)}
    >
      {category === 'backlog' && (
        <circle
          cx='7'
          cy='7'
          r='5.75'
          stroke='currentColor'
          strokeWidth='1.5'
          strokeDasharray='1.9 1.9'
        />
      )}
      {category === 'todo' && (
        <circle cx='7' cy='7' r='5.75' stroke='currentColor' strokeWidth='1.5' />
      )}
      {category === 'started' && (
        <>
          <circle cx='7' cy='7' r='5.75' stroke='currentColor' strokeWidth='1.5' />
          <path d='M7 3.5a3.5 3.5 0 0 1 0 7z' fill='currentColor' />
        </>
      )}
      {category === 'done' && (
        <>
          <circle cx='7' cy='7' r='6.5' fill='currentColor' />
          <path
            d='M4.4 7.2l1.85 1.85L9.7 5.4'
            stroke='#0c0c0b'
            strokeWidth='1.5'
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        </>
      )}
      {category === 'canceled' && (
        <>
          <circle cx='7' cy='7' r='5.75' stroke='currentColor' strokeWidth='1.5' />
          <path
            d='M5 5l4 4M9 5l-4 4'
            stroke='currentColor'
            strokeWidth='1.4'
            strokeLinecap='round'
          />
        </>
      )}
    </svg>
  );
}

/**
 * Priority as Linear draws it: three bars, as many filled as the priority is high, an orange
 * square for urgent, and three dashes for none.
 */
export function PriorityIcon({
  priority,
  size = 14,
  className
}: {
  priority: number;
  size?: number;
  className?: string;
}) {
  const label = COPY.issues.priorities[priority] ?? COPY.issues.priorities[0];
  if (priority === 1) {
    return (
      <svg
        width={size}
        height={size}
        viewBox='0 0 14 14'
        role='img'
        aria-label={label}
        className={cn('shrink-0', className)}
      >
        <rect x='1' y='1' width='12' height='12' rx='3' className='fill-flag' />
        <rect x='6.2' y='3.4' width='1.6' height='4.6' rx='0.8' fill='#0c0c0b' />
        <rect x='6.2' y='9.2' width='1.6' height='1.6' rx='0.8' fill='#0c0c0b' />
      </svg>
    );
  }
  if (priority === 0) {
    return (
      <svg
        width={size}
        height={size}
        viewBox='0 0 14 14'
        role='img'
        aria-label={label}
        className={cn('shrink-0 text-foreground-subtle', className)}
      >
        <rect x='1.5' y='6.2' width='3' height='1.6' rx='0.8' fill='currentColor' />
        <rect x='5.5' y='6.2' width='3' height='1.6' rx='0.8' fill='currentColor' />
        <rect x='9.5' y='6.2' width='3' height='1.6' rx='0.8' fill='currentColor' />
      </svg>
    );
  }
  // 2 is high with three bars, 3 medium with two, 4 low with one.
  const filled = 5 - priority;
  return (
    <svg
      width={size}
      height={size}
      viewBox='0 0 14 14'
      role='img'
      aria-label={label}
      className={cn('shrink-0 text-foreground-muted', className)}
    >
      {[0, 1, 2].map((index) => (
        <rect
          key={index}
          x={1.5 + index * 4}
          y={9 - index * 3}
          width='3'
          height={3 + index * 3}
          rx='0.9'
          fill='currentColor'
          opacity={index < filled ? 1 : 0.25}
        />
      ))}
    </svg>
  );
}
