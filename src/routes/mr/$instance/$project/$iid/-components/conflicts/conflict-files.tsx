import { useState } from 'react';

import { FaCheck } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import type { ConflictFileInfo, Side } from '@/lib/bindings.gen';
import { cn } from '@/lib/utils';

import { CONFLICT_COPY } from '@/constants';

const copy = CONFLICT_COPY.files;

type Props = {
  files: ConflictFileInfo[];
  selected: string | null;
  busy: boolean;
  onSelect: (path: string) => void;
  onResolveAll: (side: Side) => void;
};

const SIDE_LABEL: Record<Side, string> = {
  source: copy.allSource,
  target: copy.allTarget,
  both: copy.allBoth
};

/** The files of the session, with what is left in each, and the buttons that settle all of them. */
export function ConflictFiles({ files, selected, busy, onSelect, onResolveAll }: Props) {
  const [confirming, setConfirming] = useState<Side | null>(null);
  const open = files.filter((file) => !file.resolved).length;
  return (
    <aside className='flex w-[280px] shrink-0 flex-col border-r border-line-subtle'>
      <div className='flex h-10 shrink-0 items-center justify-between px-3'>
        <span className='text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
          {copy.title}
        </span>
        <span className='text-xs text-foreground-subtle tabular-nums'>{files.length}</span>
      </div>
      <nav aria-label={copy.title} className='min-h-0 flex-1 overflow-y-auto px-2 pb-2'>
        {files.map((file) => {
          const slash = file.path.lastIndexOf('/');
          const name = file.path.slice(slash + 1);
          const dir = slash >= 0 ? file.path.slice(0, slash) : '';
          return (
            <button
              key={file.path}
              type='button'
              data-file={file.path}
              onClick={() => onSelect(file.path)}
              className={cn(
                'flex w-full items-start gap-2 rounded-[10px] px-2.5 py-2 text-left transition-colors motion-reduce:transition-none',
                selected === file.path ? 'row-selected' : 'row-hover'
              )}
            >
              <span
                className={cn(
                  'mt-1 grid size-4 shrink-0 place-items-center rounded-full',
                  file.resolved ? 'bg-positive/20 text-positive' : 'bg-warning/20 text-warning'
                )}
                aria-label={file.resolved ? copy.resolved : copy.unresolved}
              >
                {file.resolved ? (
                  <FaCheck size={8} />
                ) : (
                  <span className='size-1.5 rounded-full bg-warning' />
                )}
              </span>
              <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
                <span className='truncate font-mono text-[12.5px]'>{name}</span>
                {dir && (
                  <span className='truncate font-mono text-[11px] text-foreground-subtle'>
                    {dir}
                  </span>
                )}
                <span className='flex flex-wrap gap-1.5 text-[11px] text-foreground-subtle'>
                  <span>{copy.kinds[file.kind]}</span>
                  {file.binary && <span>· {copy.binary}</span>}
                  {file.tooLarge && <span>· {copy.tooLarge}</span>}
                  {!file.resolved && file.hunks > 0 && <span>· {copy.conflicts(file.hunks)}</span>}
                </span>
              </span>
            </button>
          );
        })}
      </nav>
      {open > 0 && (
        <div className='flex shrink-0 flex-col gap-1.5 border-t border-line-subtle p-3'>
          <span className='text-xs text-foreground-subtle'>{copy.resolveAll}</span>
          <div className='flex flex-wrap gap-1.5'>
            {(['source', 'target', 'both'] as const).map((side) => (
              <Button
                key={side}
                variant='secondary'
                size='xs'
                disabled={busy}
                onClick={() => setConfirming(side)}
              >
                {SIDE_LABEL[side]}
              </Button>
            ))}
          </div>
        </div>
      )}
      <Dialog open={confirming !== null} onOpenChange={(value) => !value && setConfirming(null)}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>
              {copy.confirmTitle(
                confirming ? SIDE_LABEL[confirming].replace('All with ', '').toLowerCase() : ''
              )}
            </DialogTitle>
            <DialogDescription>{copy.confirmBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setConfirming(null)}>
              {CONFLICT_COPY.finish.cancel}
            </Button>
            <Button
              onClick={() => {
                if (confirming) onResolveAll(confirming);
                setConfirming(null);
              }}
            >
              {copy.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}
