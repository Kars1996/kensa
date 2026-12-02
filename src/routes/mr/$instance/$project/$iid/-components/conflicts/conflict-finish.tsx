import { useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useSetting } from '@/hooks/use-setting';
import type { ConflictStatus } from '@/lib/bindings.gen';
import { isRunning, NO_FLAGS, startRun, useGitRun } from '@/lib/git-runs';
import { commands } from '@/lib/ipc';

import { CONFLICT_COPY } from '@/constants';

import { ConflictRun } from './conflict-run';

const copy = CONFLICT_COPY.finish;

type Props = {
  status: ConflictStatus;
  /** The key of the run in the checks store. It must not clash with a local repo's id. */
  runKey: number;
  onStatus: (status: ConflictStatus) => void;
  onPushed: () => void;
  onUpdate: () => void;
  onAbort: () => void;
};

/** The commit message, the commit and push buttons, and the output of both. */
export function ConflictFinish({ status, runKey, onStatus, onPushed, onUpdate, onAbort }: Props) {
  const queryClient = useQueryClient();
  const [pushDefault] = useSetting('conflictPush');
  const [message, setMessage] = useState(status.mergeMessage);
  const [discarding, setDiscarding] = useState(false);
  const { run } = useGitRun(runKey);
  const busy = run !== null && isRunning({ run, open: false });
  const session = status.session.id;
  const rebase = status.session.strategy === 'rebase';
  const unresolved = status.total - status.resolved;

  const push = async () => {
    const result = await startRun(queryClient, runKey, {
      op: 'push',
      exec: (opId, flags) => commands.pushConflicts(session, opId, flags.noVerify),
      flags: NO_FLAGS,
      stagedBefore: []
    });
    if (result?.outcome === 'passed') onPushed();
  };
  const commit = async (thenPush: boolean) => {
    const result = await startRun(queryClient, runKey, {
      op: 'commit',
      exec: (opId, flags) => commands.commitConflicts(session, opId, message, flags.noVerify),
      flags: NO_FLAGS,
      stagedBefore: [],
      refresh: () => commands.conflictStatus(session).then(onStatus)
    });
    if (result?.outcome !== 'passed') return;
    const next = await commands.conflictStatus(session);
    onStatus(next);
    // A rebase that stopped on the next commit has more files to settle.
    if (next.phase === 'committed' && thenPush) await push();
  };

  const ready = status.phase === 'readyToCommit';
  const committed = status.phase === 'committed';
  return (
    <div className='flex min-h-0 shrink-0 flex-col'>
      <ConflictRun runKey={runKey} onUpdate={onUpdate} />
      <div className='flex shrink-0 flex-wrap items-center gap-3 border-t border-line bg-surface-1 px-4 py-3'>
        {status.phase === 'resolving' && (
          <span className='flex-1 text-[13px] text-foreground-muted'>
            {copy.unresolved(unresolved)}
          </span>
        )}
        {ready && !rebase && (
          <label className='flex min-w-[260px] flex-1 items-center gap-2 text-[13px] text-foreground-muted'>
            <span className='shrink-0'>{copy.message}</span>
            <Input
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              aria-label={copy.message}
              className='h-8 font-mono text-[12.5px]'
            />
          </label>
        )}
        {ready && rebase && (
          <span className='flex-1 text-[13px] text-foreground-muted'>{copy.rebasePush}</span>
        )}
        {committed && (
          <span className='flex-1 text-[13px] text-foreground-muted'>{copy.committed}</span>
        )}
        {status.stale && (
          <span
            className='flex items-center gap-2 text-[13px] text-warning'
            data-tip={copy.staleBody}
          >
            {copy.stale}
            <Button size='sm' variant='secondary' disabled={busy} onClick={onUpdate}>
              {copy.update}
            </Button>
          </span>
        )}
        <Button variant='ghost' size='sm' disabled={busy} onClick={() => setDiscarding(true)}>
          {copy.abort}
        </Button>
        {ready && !rebase && (
          <>
            <Button
              variant={pushDefault ? 'secondary' : 'default'}
              disabled={busy || !message.trim()}
              onClick={() => void commit(false)}
            >
              {copy.commit}
            </Button>
            <Button
              variant={pushDefault ? 'default' : 'secondary'}
              disabled={busy || !message.trim()}
              onClick={() => void commit(true)}
            >
              {copy.commitAndPush}
            </Button>
          </>
        )}
        {ready && rebase && (
          <Button disabled={busy} onClick={() => void commit(pushDefault)}>
            {copy.continueRebase(status.step, status.steps)}
          </Button>
        )}
        {committed && (
          <Button disabled={busy} onClick={() => void push()}>
            {busy ? copy.pushing : copy.push}
          </Button>
        )}
      </div>
      <Dialog open={discarding} onOpenChange={setDiscarding}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{copy.abortTitle}</DialogTitle>
            <DialogDescription>{copy.abortBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setDiscarding(false)}>
              {copy.cancel}
            </Button>
            <Button
              variant='destructive'
              onClick={() => {
                setDiscarding(false);
                onAbort();
              }}
            >
              {copy.abortConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
