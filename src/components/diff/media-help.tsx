import { FaTimes } from 'react-icons/fa';

import { TIP_KEY, TIP_SURFACE } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const copy = COPY.media;

type Props = {
  rows: ReadonlyArray<readonly [string, string]>;
  onClose: () => void;
  className?: string;
};

/** The keys of a media viewer, in a panel on top of it. `?` or Esc closes it. */
export function MediaHelp({ rows, onClose, className }: Props) {
  return (
    <div
      role='dialog'
      aria-label={copy.keysTitle}
      className={cn(
        TIP_SURFACE,
        'absolute top-2 right-2 z-20 w-[310px] max-w-[calc(100%-16px)] p-3',
        className
      )}
    >
      <div className='mb-2 flex items-center justify-between'>
        <p className='text-[13px] font-medium'>{copy.keysTitle}</p>
        <button
          type='button'
          aria-label={COPY.errors.dismiss}
          onClick={onClose}
          className='grid size-5 place-items-center rounded text-foreground-subtle hover:bg-white/8 hover:text-foreground'
        >
          <FaTimes size={10} />
        </button>
      </div>
      <dl className='grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5'>
        {rows.map(([keys, action]) => (
          <div key={keys} className='contents'>
            <dt className='flex flex-wrap gap-1'>
              {keys.split(', ').map((group) => (
                <kbd key={group} className={cn(TIP_KEY, 'px-1.5')}>
                  {group}
                </kbd>
              ))}
            </dt>
            <dd className='text-foreground-muted'>{action}</dd>
          </div>
        ))}
      </dl>
      <p className='mt-2.5 text-[11px] text-foreground-subtle'>{COPY.imageDiff.helpClose}</p>
    </div>
  );
}
