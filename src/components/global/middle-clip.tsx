import { cn } from '@/lib/utils';

type Props = {
  text: string;
  /** The least characters kept at the end. The whole file name is kept when it is longer. */
  tail?: number;
  className?: string;
};

/**
 * A path that is cut in the middle when it is too long, so the start and the file name both
 * show: `src/components/…/patch-view.tsx`. It fills the width it is given.
 */
export function MiddleClip({ text, tail = 14, className }: Props) {
  const name = text.length - (text.lastIndexOf('/') + 1);
  const keep = Math.min(text.length, Math.max(tail, name));
  const head = text.slice(0, text.length - keep);
  return (
    <span aria-label={text} className={cn('flex min-w-0', className)}>
      <span aria-hidden className='truncate'>
        {head}
      </span>
      <span aria-hidden className='shrink-0 whitespace-pre'>
        {text.slice(text.length - keep)}
      </span>
    </span>
  );
}
