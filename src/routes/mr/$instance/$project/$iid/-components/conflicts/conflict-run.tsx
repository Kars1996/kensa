import { useEffect, useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import { FaCheck, FaTimes } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import {
  cancelRun,
  currentStep,
  dismissRun,
  formatElapsed,
  rerun,
  setPanelOpen,
  useGitRun,
  type GitOp
} from '@/lib/git-runs';
import { OutputLog } from '@/routes/local/$repo/-components/checks-log';

import { CONFLICT_COPY, COPY } from '@/constants';

const copy = COPY.gitChecks;

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

type Props = {
  runKey: number;
  /** Start the session again, for a branch that moved on the host. */
  onUpdate: () => void;
};

/** The output of the merge commit and the push, with hooks as they run, and what to do when one fails. */
export function ConflictRun({ runKey, onUpdate }: Props) {
  const queryClient = useQueryClient();
  const { run, open } = useGitRun(runKey);
  const running = run !== null && run.result === null && run.error === null;
  const now = useNow(running);
  if (!run) return null;
  const result = run.result;
  const op = run.spec.op as GitOp;
  const failed = !running && (run.error !== null || result?.outcome !== 'passed');
  const kind = result?.failure ?? null;
  const elapsed = (run.endedAt ?? now) - run.startedAt;

  let title: string = copy.running[op];
  let body: string | null = null;
  if (running) {
    const step = currentStep(run.lines);
    title = step ? `${copy.running[op]} ${step}` : copy.running[op];
  } else if (run.error !== null) {
    title = copy.outcome.couldNotStart;
    body = run.error;
  } else if (result?.outcome === 'passed') {
    title = copy.outcome.passed[op];
  } else if (result?.outcome === 'cancelled') {
    title = copy.outcome.cancelled;
  } else if (result?.outcome === 'timedOut') {
    title = copy.outcome.timedOut(Math.round(elapsed / 1000));
  } else if (result) {
    if (kind === 'hook') {
      title = copy.kinds.hook.title(result.hook, op);
      body = copy.kinds.hook.body[op];
    } else if (kind === 'rejected' || kind === 'diverged') {
      title = copy.kinds.rejected.title;
      body = CONFLICT_COPY.finish.rejected;
    } else if (kind === 'protected') {
      title = copy.kinds.protected.title;
      body = CONFLICT_COPY.finish.protectedBranch;
    } else if (kind === 'auth') {
      title = copy.kinds.auth.title;
      body = CONFLICT_COPY.finish.auth;
    } else if (kind && kind in copy.kinds) {
      ({ title, body } = copy.kinds[kind as keyof typeof copy.kinds] as {
        title: string;
        body: string;
      });
    } else {
      title = copy.outcome.failed;
    }
  }
  const updateHelps = kind === 'rejected' || kind === 'diverged';
  return (
    <section
      aria-label={copy.ops[op]}
      className='flex max-h-[45%] shrink-0 flex-col border-t border-line bg-background'
    >
      <div className='flex h-10 shrink-0 items-center gap-2.5 px-3'>
        <span className='grid size-5 shrink-0 place-items-center'>
          {running ? (
            <span className='block size-3.5 animate-spin rounded-full border-2 border-info border-t-transparent motion-reduce:animate-none' />
          ) : failed ? (
            <FaTimes size={13} className='text-negative' />
          ) : (
            <FaCheck size={12} className='text-positive' />
          )}
        </span>
        <span className='shrink-0 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
          {copy.ops[op]}
        </span>
        <span className='min-w-0 flex-1 truncate text-[13px] font-medium'>{title}</span>
        <span className='shrink-0 font-mono text-xs text-foreground-subtle tabular-nums'>
          {running ? copy.elapsed(formatElapsed(elapsed)) : copy.took(formatElapsed(elapsed))}
        </span>
        {running && (
          <Button variant='secondary' size='sm' onClick={() => cancelRun(runKey)}>
            {copy.actions.cancel}
          </Button>
        )}
        <Button variant='ghost' size='sm' onClick={() => setPanelOpen(runKey, !open)}>
          {open ? copy.hideOutput : copy.showOutput}
        </Button>
        {!running && (
          <button
            type='button'
            aria-label={copy.actions.close}
            onClick={() => dismissRun(runKey)}
            className='grid size-7 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-surface-2 hover:text-foreground'
          >
            <FaTimes size={12} />
          </button>
        )}
      </div>
      {(open || failed) && (
        <div className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-3'>
          {failed && body && <p className='text-[13px] leading-5 text-foreground-muted'>{body}</p>}
          {failed && (
            <div className='flex flex-wrap gap-2'>
              {updateHelps && (
                <Button size='sm' onClick={onUpdate}>
                  {CONFLICT_COPY.finish.update}
                </Button>
              )}
              {kind !== 'protected' && kind !== 'auth' && (
                <Button
                  variant={updateHelps ? 'secondary' : 'default'}
                  size='sm'
                  onClick={() => void rerun(queryClient, runKey, {})}
                >
                  {copy.actions.rerun}
                </Button>
              )}
              {kind === 'hook' && (
                <Button
                  variant='secondary'
                  size='sm'
                  onClick={() => void rerun(queryClient, runKey, { noVerify: true })}
                >
                  {CONFLICT_COPY.finish.skipHooks}
                </Button>
              )}
            </div>
          )}
          <OutputLog lines={run.lines} version={run.version} className={failed ? 'h-48' : 'h-32'} />
        </div>
      )}
    </section>
  );
}
