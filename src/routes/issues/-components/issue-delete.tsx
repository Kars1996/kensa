import { useCallback, useState } from 'react';

import { ConfirmDialog } from '@/components/global/confirm-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useSetting } from '@/hooks/use-setting';
import type { DeletedIssue, Issue } from '@/lib/bindings.gen';
import { formatAge } from '@/lib/format';
import { describeError } from '@/lib/ipc';
import { ageSeconds } from '@/lib/issues-model';
import { useDeletedActions, useDeletedIssues, useIssueDeletion } from '@/lib/issues-queries';
import { childrenOfIssue } from '@/lib/issues-requests';

import { COPY } from '@/constants';

type Pending = { issues: Issue[]; children: number };

/**
 * Deleting issues: ask first (unless the setting is off), then delete. The question names the
 * sub-issues that stay and lose their parent. `ask` takes the issues to delete and the loaded rows,
 * which tell how many sub-issues each one has. `after` runs once the issues are on their way out.
 */
export function useDeleteFlow(after?: () => void) {
  const copy = COPY.issues.delete;
  const [confirmFirst] = useSetting('issuesConfirmDelete');
  const { remove } = useIssueDeletion();
  const [pending, setPending] = useState<Pending | null>(null);

  const run = useCallback(
    (issues: Issue[]) => {
      void remove(issues);
      after?.();
    },
    [remove, after]
  );
  const ask = useCallback(
    (issues: Issue[], loaded: Issue[]) => {
      if (issues.length === 0) return;
      const chosen = new Set(issues.map((issue) => `${issue.instanceId}:${issue.id}`));
      // A sub-issue that is deleted too does not lose anything.
      const children = issues.reduce(
        (sum, issue) =>
          sum +
          Math.max(
            0,
            childrenOfIssue(issue, loaded) -
              loaded.filter(
                (other) =>
                  other.parentId === issue.id &&
                  other.instanceId === issue.instanceId &&
                  chosen.has(`${other.instanceId}:${other.id}`)
              ).length
          ),
        0
      );
      if (confirmFirst) setPending({ issues, children });
      else run(issues);
    },
    [confirmFirst, run]
  );

  const count = pending?.issues.length ?? 0;
  const dialog = (
    <ConfirmDialog
      open={pending !== null}
      title={copy.title(count)}
      body={copy.body(count, pending?.issues[0]?.key ?? '')}
      extra={
        pending && pending.children > 0 ? (
          <p
            role='note'
            className='rounded-lg bg-white/5 px-3 py-2 text-[13px] text-foreground-muted'
          >
            {count === 1 ? copy.children(pending.children) : copy.childrenMany(pending.children)}
          </p>
        ) : null
      }
      confirm={copy.confirm}
      cancel={copy.cancel}
      destructive
      onClose={() => setPending(null)}
      onConfirm={() => {
        if (pending) run(pending.issues);
        setPending(null);
      }}
    />
  );
  return { ask, dialog, open: pending !== null };
}

function DeletedRow({
  item,
  allowDestroy,
  onRestore,
  onDestroy,
  busy
}: {
  item: DeletedIssue;
  allowDestroy: boolean;
  onRestore: () => void;
  onDestroy: () => void;
  busy: boolean;
}) {
  const copy = COPY.issues.delete;
  const seconds = ageSeconds(item.deletedAt);
  const age = seconds === null ? '' : formatAge(seconds);
  return (
    <li className='flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/5'>
      <span className='w-14 shrink-0 font-mono text-xs text-foreground-subtle'>{item.key}</span>
      <span className='flex min-w-0 flex-1 flex-col'>
        <span className='truncate text-[13.5px]'>{item.title}</span>
        <span className='truncate text-xs text-foreground-subtle'>
          {item.project}
          {item.kind ? ` · ${item.kind}` : ''}
          {age
            ? ` · ${item.deletedBy ? copy.deletedBy(item.deletedBy, age) : copy.deletedAgo(age)}`
            : ''}
        </span>
      </span>
      <Button variant='secondary' size='sm' disabled={busy} onClick={onRestore}>
        {copy.restore}
      </Button>
      {allowDestroy && (
        <Button
          variant='ghost'
          size='sm'
          disabled={busy}
          onClick={onDestroy}
          className='text-negative'
        >
          {copy.destroy}
        </Button>
      )}
    </li>
  );
}

/** The recycle bin of the host: what was deleted lately, with Restore. Permanent delete is a setting. */
export function RecentlyDeleted({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = COPY.issues.delete;
  const [allowDestroy] = useSetting('issuesAllowDestroy');
  const { data, isPending, error, refetch } = useDeletedIssues(open);
  const { restore, destroy } = useDeletedActions();
  const [destroying, setDestroying] = useState<DeletedIssue | null>(null);
  const busy = restore.isPending || destroy.isPending;
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className='sm:max-w-xl'>
          <DialogHeader>
            <DialogTitle>{copy.recentTitle}</DialogTitle>
            <DialogDescription>{copy.recentBody}</DialogDescription>
          </DialogHeader>
          <div className='max-h-[55vh] min-h-24 overflow-y-auto'>
            {error ? (
              <div className='flex flex-col items-start gap-2 py-2 text-[13px] text-foreground-muted'>
                <p>{copy.loadFailed}</p>
                <p className='text-foreground-subtle'>{describeError(error)}</p>
                <Button variant='secondary' size='sm' onClick={() => void refetch()}>
                  {COPY.issues.states.retry}
                </Button>
              </div>
            ) : isPending ? (
              <div aria-busy className='flex flex-col gap-2 py-1'>
                <Skeleton className='h-9 w-full bg-white/6' />
                <Skeleton className='h-9 w-full bg-white/6' />
              </div>
            ) : data.length === 0 ? (
              <div className='py-6 text-center'>
                <p className='text-[14px] font-medium'>{copy.recentEmpty}</p>
                <p className='mt-1 text-[13px] text-foreground-subtle'>{copy.recentEmptyBody}</p>
              </div>
            ) : (
              <ul>
                {data.map((item) => (
                  <DeletedRow
                    key={`${item.instanceId}:${item.id}`}
                    item={item}
                    busy={busy}
                    allowDestroy={allowDestroy}
                    onRestore={() => restore.mutate(item)}
                    onDestroy={() => setDestroying(item)}
                  />
                ))}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={destroying !== null}
        title={copy.destroyTitle(destroying?.key ?? '')}
        body={copy.destroyBody}
        extra={<p className='text-xs text-foreground-subtle'>{copy.permissionHint}</p>}
        confirm={copy.destroy}
        cancel={copy.cancel}
        destructive
        onClose={() => setDestroying(null)}
        onConfirm={() => {
          if (destroying) destroy.mutate(destroying);
          setDestroying(null);
        }}
      />
    </>
  );
}
