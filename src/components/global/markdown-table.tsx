import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/**
 * The table parts of rendered markdown. Every place that renders markdown uses these, so a table
 * looks the same in a comment, a description, an issue and an AI answer. A wide table scrolls
 * sideways inside its own frame and never widens the page.
 */
export function MarkdownTable({ children }: ComponentProps<'table'>) {
  return (
    <div className='my-2 max-w-full overflow-x-auto rounded-[10px] ring-1 ring-line'>
      <table className='w-max min-w-full border-collapse text-[13px] [&_tbody_tr:nth-child(even)]:bg-secondary/40 [&_tbody_tr:last-child_td]:border-b-0'>
        {children}
      </table>
    </div>
  );
}

// GFM alignment arrives as an inline `text-align` on each cell. A cell must pass it on.
export function MarkdownTh({ children, style }: ComponentProps<'th'>) {
  return (
    <th
      style={style}
      className='border-b border-line-strong bg-secondary px-3 py-1.5 text-left font-medium text-foreground'
    >
      {children}
    </th>
  );
}

export function MarkdownTd({ children, style }: ComponentProps<'td'>) {
  return (
    <td
      style={style}
      className={cn(
        'max-w-[28rem] border-b border-line-subtle px-3 py-1.5 align-top break-words text-foreground-muted'
      )}
    >
      {children}
    </td>
  );
}
