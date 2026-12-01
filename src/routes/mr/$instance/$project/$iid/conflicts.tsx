import { useEffect, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useHotkeys } from 'react-hotkeys-hook';

import { Segmented } from '@/components/global/segmented';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { useConflictRepo, useConflictSession } from '@/hooks/use-conflicts';
import type { Strategy } from '@/lib/bindings.gen';
import { instancesQuery, mergeRequestQuery } from '@/lib/queries';

import { CONFLICT_COPY, COPY } from '@/constants';

import { ConflictFile } from './-components/conflicts/conflict-file';
import { ConflictFiles } from './-components/conflicts/conflict-files';
import { ConflictFinish } from './-components/conflicts/conflict-finish';
import { NoClone, Preparing, PrepareFailed, Pushed } from './-components/conflicts/conflict-setup';

export const Route = createFileRoute('/mr/$instance/$project/$iid/conflicts')({
  component: ConflictsPage
});

const copy = CONFLICT_COPY;

function ConflictsPage() {
  const params = Route.useParams();
  const navigate = useNavigate();
  const instanceId = Number(params.instance);
  const projectId = Number(params.project);
  const iid = Number(params.iid);
  const { data } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const { data: instances = [] } = useQuery(instancesQuery);
  const instance = instances.find((item) => item.id === instanceId);
  const row = data?.row;
  const clone = useConflictRepo(instanceId, row?.projectPath ?? '');
  const [pushed, setPushed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [switching, setSwitching] = useState<Strategy | null>(null);

  const request = {
    instanceId,
    projectId,
    iid,
    projectPath: row?.projectPath ?? '',
    sourceBranch: row?.sourceBranch ?? '',
    targetBranch: row?.targetBranch ?? ''
  };
  const session = useConflictSession(clone.repo?.id ?? null, request, Boolean(row) && !pushed);
  const { status } = session;
  const files = status?.files ?? [];
  const busy =
    session.choose.isPending ||
    session.chooseAll.isPending ||
    session.save.isPending ||
    session.reopen.isPending ||
    session.restart.isPending;

  // The first file that still has a conflict is open, until the user picks another.
  const current =
    files.find((file) => file.path === selected) ??
    files.find((file) => !file.resolved) ??
    files[0] ??
    null;
  const move = (step: number) => {
    if (files.length === 0 || !current) return;
    const index = files.findIndex((file) => file.path === current.path);
    setSelected(files[(index + step + files.length) % files.length]?.path ?? null);
  };
  useHotkeys(']', () => move(1), [files, current]);
  useHotkeys('[', () => move(-1), [files, current]);
  // The file list scrolls to the open file.
  useEffect(() => {
    if (!current) return;
    document
      .querySelector(`[data-file="${CSS.escape(current.path)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  if (!row) return <p className='p-6 text-[13px] text-foreground-subtle'>{COPY.mr.loading}</p>;
  const back = () => void navigate({ to: '/mr/$instance/$project/$iid', params, replace: true });

  if (pushed) {
    return <Pushed onBack={back} />;
  }
  if (!clone.repo) {
    if (clone.pending) return <Preparing />;
    return (
      <NoClone
        instance={instance}
        projectPath={row.projectPath}
        webUrl={row.webUrl}
        locating={clone.locate.isPending}
        onLocate={() => clone.locate.mutate()}
        onCloned={() => void clone.refresh()}
      />
    );
  }
  if (session.query.isError) {
    return (
      <PrepareFailed
        error={session.query.error}
        instance={instance}
        webUrl={row.webUrl}
        onRetry={() => void session.query.refetch()}
      />
    );
  }
  if (session.restart.isPending || !status) return <Preparing />;

  const percent = status.total === 0 ? 100 : Math.round((status.resolved / status.total) * 100);
  const strategy = status.session.strategy;
  const switchTo = (next: Strategy) => {
    if (next === strategy) return;
    if (status.resolved === 0) session.restart.mutate(next);
    else setSwitching(next);
  };

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div className='flex h-12 shrink-0 items-center gap-4 px-4 shadow-[inset_0_-1px_0_var(--color-line-subtle)]'>
        <div className='flex min-w-[220px] flex-col gap-1'>
          <span className='text-[13px] font-medium'>
            {copy.files.progress(status.resolved, status.total)}
            {status.step && status.steps && status.steps > 1 && (
              <span className='ml-2 font-normal text-foreground-subtle'>
                {copy.finish.continueRebase(status.step, status.steps)}
              </span>
            )}
          </span>
          <span
            role='progressbar'
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className='block h-1 w-full overflow-hidden rounded-full bg-surface-3'
          >
            <span
              className='block h-full rounded-full bg-[image:var(--gradient-brand)] transition-[width] motion-reduce:transition-none'
              style={{ width: `${percent}%` }}
            />
          </span>
        </div>
        <span className='flex-1' />
        <Segmented
          value={strategy}
          onChange={switchTo}
          options={[
            { value: 'merge', label: copy.strategy.merge },
            { value: 'rebase', label: copy.strategy.rebase }
          ]}
        />
      </div>
      <div className='flex min-h-0 flex-1'>
        <ConflictFiles
          files={files}
          selected={current?.path ?? null}
          busy={busy}
          onSelect={setSelected}
          onResolveAll={(side) => session.chooseAll.mutate(side)}
        />
        <main className='flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-4'>
          {current ? (
            <>
              <h2 className='truncate font-mono text-[13px] font-medium'>{current.path}</h2>
              <ConflictFile
                key={`${status.session.id}:${current.path}:${current.resolved}`}
                session={status.session.id}
                file={current}
                busy={busy}
                onSave={(text, crlf) => session.save.mutate({ path: current.path, text, crlf })}
                onChoose={(side) => session.choose.mutate({ path: current.path, side })}
                onReopen={() => session.reopen.mutate(current.path)}
              />
            </>
          ) : (
            <p className='text-[13.5px] text-foreground-muted'>
              {status.phase === 'upToDate' ? copy.files.upToDate : copy.files.clean}
            </p>
          )}
          {(session.choose.error ||
            session.save.error ||
            session.reopen.error ||
            session.chooseAll.error) && (
            <p className='text-[13px] text-negative'>
              {String(
                (
                  (session.choose.error ??
                    session.save.error ??
                    session.reopen.error ??
                    session.chooseAll.error) as { message?: string }
                ).message ?? ''
              )}
            </p>
          )}
        </main>
      </div>
      {status.phase !== 'upToDate' && (
        <ConflictFinish
          key={status.session.id}
          status={status}
          runKey={-(status.session.repoId + 1)}
          onStatus={session.put}
          onPushed={() => {
            setPushed(true);
            session.invalidateRequest();
            // The host takes a moment to check the request again.
            setTimeout(session.invalidateRequest, 4000);
            setTimeout(session.invalidateRequest, 12000);
          }}
          onUpdate={() => session.restart.mutate(undefined)}
          onAbort={() => session.abort.mutate(undefined, { onSuccess: back })}
        />
      )}
      <Dialog open={switching !== null} onOpenChange={(open) => !open && setSwitching(null)}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{copy.strategy.switchTitle}</DialogTitle>
            <DialogDescription>{copy.strategy.switchBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setSwitching(null)}>
              {copy.finish.cancel}
            </Button>
            <Button
              onClick={() => {
                if (switching) session.restart.mutate(switching);
                setSwitching(null);
              }}
            >
              {copy.finish.restart}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
