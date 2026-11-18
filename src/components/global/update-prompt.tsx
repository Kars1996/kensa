import { useEffect } from 'react';

import { relaunch } from '@tauri-apps/plugin-process';
import { motion } from 'motion/react';

import { LiquidMetalMark } from '@/components/brand/liquid-metal-mark';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useSetting } from '@/hooks/use-setting';
import { checkForUpdates, dismissUpdate, installUpdate, useUpdateState } from '@/lib/updater';

import { COPY } from '@/constants';

const copy = COPY.update;
const HOUR = 60 * 60 * 1000;

/** Look for an update a little after start, then every six hours while the app is open. */
export function useAutoUpdate() {
  const [enabled] = useSetting('autoUpdate');
  const [skipped] = useSetting('skippedVersion');
  useEffect(() => {
    if (!enabled || import.meta.env.DEV) return;
    const first = window.setTimeout(() => void checkForUpdates(skipped), 8000);
    const every = window.setInterval(() => void checkForUpdates(skipped), 6 * HOUR);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, [enabled, skipped]);
}

/** The prompt that offers an update: what is new, then Install, Later or Skip this version. */
export function UpdatePrompt() {
  const update = useUpdateState();
  const [, setSkipped] = useSetting('skippedVersion');
  const open =
    ['available', 'downloading', 'ready', 'error'].includes(update.phase) && !!update.version;
  const busy = update.phase === 'downloading';
  const notes = (update.notes ?? '')
    .split('\n')
    .map((line) => line.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && dismissUpdate()}>
      <DialogContent showCloseButton={false} className='gap-0 overflow-hidden p-0 sm:max-w-[440px]'>
        <div className='flex items-center gap-4 px-6 pt-6 pb-4'>
          <LiquidMetalMark variant='tile' size={56} />
          <div className='min-w-0'>
            <DialogTitle className='text-[17px] leading-6 font-semibold'>
              {copy.title(update.version ?? '')}
            </DialogTitle>
            <DialogDescription className='mt-0.5 text-[13px]'>
              {update.phase === 'ready'
                ? copy.ready
                : update.phase === 'error'
                  ? copy.failed
                  : copy.body(__APP_VERSION__)}
            </DialogDescription>
          </div>
        </div>
        {notes.length > 0 && update.phase !== 'error' && (
          <ul className='mx-6 mb-4 flex max-h-40 flex-col gap-1.5 overflow-y-auto rounded-xl bg-well p-3.5 text-[13px] leading-5 text-foreground-muted ring-1 ring-white/7'>
            {notes.map((line) => (
              <li key={line} className='flex gap-2'>
                <span className='text-foreground-subtle'>•</span>
                {line}
              </li>
            ))}
          </ul>
        )}
        {update.phase === 'error' && (
          <p className='mx-6 mb-4 rounded-lg bg-negative/10 px-3 py-2 text-xs leading-5 break-words text-negative'>
            {update.error}
          </p>
        )}
        {(busy || update.phase === 'ready') && (
          <div className='mx-6 mb-4 h-1.5 overflow-hidden rounded-full bg-secondary'>
            <motion.div
              className='h-full origin-left rounded-full'
              style={{ background: 'var(--gradient-brand)' }}
              animate={{ scaleX: update.progress }}
              transition={{ duration: 0.15, ease: 'linear' }}
            />
          </div>
        )}
        <div className='flex items-center gap-2 bg-inset px-6 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'>
          {update.phase === 'available' && (
            <Button
              variant='ghost'
              size='sm'
              onClick={() => {
                if (update.version && !update.preview) setSkipped(update.version);
                dismissUpdate();
              }}
            >
              {copy.skip}
            </Button>
          )}
          <span className='flex-1' />
          {update.phase !== 'ready' && (
            <Button variant='ghost' size='sm' disabled={busy} onClick={dismissUpdate}>
              {copy.later}
            </Button>
          )}
          {update.phase === 'ready' && update.preview ? (
            <Button size='sm' onClick={dismissUpdate}>
              {copy.done}
            </Button>
          ) : update.phase === 'ready' ? (
            <Button size='sm' onClick={() => void relaunch()}>
              {copy.restart}
            </Button>
          ) : (
            <Button size='sm' disabled={busy} onClick={() => void installUpdate()}>
              {busy
                ? copy.downloading(Math.round(update.progress * 100))
                : update.phase === 'error'
                  ? copy.retry
                  : copy.install}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
