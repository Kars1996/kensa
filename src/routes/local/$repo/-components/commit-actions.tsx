import { useState, type ReactNode } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { PatchView } from '@/components/diff/lazy-patch-view';
import { usePatchFiles } from '@/components/diff/patch-stats';
import { Checkbox } from '@/components/global/checkbox';
import { ConfirmDialog } from '@/components/global/confirm-dialog';
import type { MenuEntry } from '@/components/global/row-menu';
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
import { Input } from '@/components/ui/input';
import { useLsp } from '@/hooks/use-lsp';
import { useSetting } from '@/hooks/use-setting';
import type { ResetMode } from '@/lib/bindings.gen';
import { commands, describeError, type LogCommit } from '@/lib/ipc';
import {
  branchesQuery,
  commitStateQuery,
  comparePatchQuery,
  resetPreviewQuery,
  revertPreviewQuery
} from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

const copy = COPY.localRepo.history.actions;

type Action =
  | { kind: 'revert' | 'cherryPick' | 'branch' | 'checkout' | 'compare'; commit: LogCommit }
  | { kind: 'reset'; commit: LogCommit; mode: ResetMode };

/** A small list of what a dialog found, under its text. */
function Notes({ children }: { children: ReactNode }) {
  return <div className='flex flex-col gap-2 text-[13px] text-foreground-muted'>{children}</div>;
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <p className='rounded-lg bg-warning/10 px-3 py-2 text-[12.5px] text-warning'>{children}</p>
  );
}

function FileList({ files }: { files: string[] }) {
  return (
    <ul className='max-h-32 overflow-y-auto rounded-lg bg-well p-2 font-mono text-xs ring-1 ring-line'>
      {files.map((file) => (
        <li key={file} className='truncate'>
          {file}
        </li>
      ))}
    </ul>
  );
}

/**
 * The actions in a commit's menu, and the dialogs they open. Each action asks the repo what it
 * would do first, so a dirty tree or a pushed commit is known before anything changes.
 */
export function useCommitActions(repoId: number) {
  const [action, setAction] = useState<Action | null>(null);
  const client = useQueryClient();
  const { showError } = useShellActions();
  const close = () => setAction(null);
  const refresh = () => client.invalidateQueries({ queryKey: queryKeys.repo(repoId) });
  const run = useMutation({
    mutationFn: (task: () => Promise<unknown>) => task(),
    onSuccess: close,
    onError: (error) => {
      close();
      showError(COPY.localRepo.actionFailed, describeError(error));
    },
    onSettled: refresh
  });

  const menu = (commit: LogCommit, isHead: boolean): MenuEntry[] => [
    'separator',
    {
      label: COPY.localRepo.history.menu.compare,
      hidden: isHead,
      onSelect: () => setAction({ kind: 'compare', commit })
    },
    {
      label: COPY.localRepo.history.menu.branchHere,
      onSelect: () => setAction({ kind: 'branch', commit })
    },
    {
      label: COPY.localRepo.history.menu.checkout,
      hidden: isHead,
      onSelect: () => setAction({ kind: 'checkout', commit })
    },
    'separator',
    {
      label: COPY.localRepo.history.menu.cherryPick,
      hidden: isHead,
      onSelect: () => setAction({ kind: 'cherryPick', commit })
    },
    {
      label: COPY.localRepo.history.menu.revert,
      onSelect: () => setAction({ kind: 'revert', commit })
    },
    {
      label: COPY.localRepo.history.menu.reset,
      hidden: isHead,
      submenu: [
        {
          label: COPY.localRepo.history.menu.resetSoft,
          onSelect: () => setAction({ kind: 'reset', commit, mode: 'soft' })
        },
        {
          label: COPY.localRepo.history.menu.resetMixed,
          onSelect: () => setAction({ kind: 'reset', commit, mode: 'mixed' })
        },
        {
          label: COPY.localRepo.history.menu.resetHard,
          destructive: true,
          onSelect: () => setAction({ kind: 'reset', commit, mode: 'hard' })
        }
      ]
    }
  ];

  const dialogs = (
    <>
      <RevertDialog
        repoId={repoId}
        commit={action?.kind === 'revert' ? action.commit : null}
        pending={run.isPending}
        onClose={close}
        onConfirm={(sha) => run.mutate(() => commands.revertCommit(repoId, sha))}
      />
      <PickDialog
        repoId={repoId}
        commit={action?.kind === 'cherryPick' ? action.commit : null}
        pending={run.isPending}
        onClose={close}
        onConfirm={(sha) => run.mutate(() => commands.cherryPickCommit(repoId, sha))}
      />
      <CheckoutDialog
        repoId={repoId}
        commit={action?.kind === 'checkout' ? action.commit : null}
        pending={run.isPending}
        onClose={close}
        onConfirm={(sha) => run.mutate(() => commands.checkoutCommit(repoId, sha))}
      />
      <BranchDialog
        repoId={repoId}
        commit={action?.kind === 'branch' ? action.commit : null}
        pending={run.isPending}
        onClose={close}
        onConfirm={(sha, name) => run.mutate(() => commands.createBranchAt(repoId, name, sha))}
      />
      <ResetDialog
        key={action?.kind === 'reset' ? action.commit.sha : 'none'}
        repoId={repoId}
        commit={action?.kind === 'reset' ? action.commit : null}
        initialMode={action?.kind === 'reset' ? action.mode : 'mixed'}
        pending={run.isPending}
        onClose={close}
        onConfirm={(sha, mode, allowPushed, discard) =>
          run.mutate(() => commands.resetToCommit(repoId, sha, mode, allowPushed, discard))
        }
      />
      <CompareDialog
        repoId={repoId}
        commit={action?.kind === 'compare' ? action.commit : null}
        onClose={close}
      />
    </>
  );

  return { menu, dialogs };
}

type DialogProps = {
  repoId: number;
  commit: LogCommit | null;
  pending: boolean;
  onClose: () => void;
};

function RevertDialog({
  repoId,
  commit,
  pending,
  onClose,
  onConfirm
}: DialogProps & { onConfirm: (sha: string) => void }) {
  const sha = commit?.sha ?? '';
  const { data: preview, isPending } = useQuery({
    ...revertPreviewQuery(repoId, sha),
    enabled: commit !== null
  });
  const blocked = !preview || preview.dirty || preview.conflicts.length > 0;
  return (
    <Dialog open={commit !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{copy.revert.title(commit?.shortSha ?? '')}</DialogTitle>
          <DialogDescription>{copy.revert.body}</DialogDescription>
        </DialogHeader>
        <Notes>
          {isPending && <p>{copy.checking}</p>}
          {preview && (
            <>
              <p>{copy.revert.files(preview.files.length)}</p>
              <FileList files={preview.files} />
              {preview.merge && <p>{copy.revert.merge}</p>}
              {preview.dirty && <Warning>{copy.dirty}</Warning>}
              {preview.conflicts.length > 0 && (
                <Warning>
                  {copy.revert.conflicts} {preview.conflicts.join(', ')}
                </Warning>
              )}
              {!preview.checked && <p>{copy.revert.unchecked}</p>}
            </>
          )}
        </Notes>
        <DialogFooter>
          <Button variant='ghost' onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button disabled={blocked || pending} onClick={() => onConfirm(sha)}>
            {copy.revert.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The state of the tree, for the dialogs that only need to know it is clean. */
function useDirty(repoId: number, sha: string, enabled: boolean) {
  const { data } = useQuery({ ...commitStateQuery(repoId, sha), enabled });
  return data;
}

function PickDialog({
  repoId,
  commit,
  pending,
  onClose,
  onConfirm
}: DialogProps & { onConfirm: (sha: string) => void }) {
  const state = useDirty(repoId, commit?.sha ?? '', commit !== null);
  const { data: branches } = useQuery(branchesQuery(repoId));
  const branch = branches?.find((item) => item.current)?.name ?? 'HEAD';
  return (
    <ConfirmDialog
      open={commit !== null}
      title={copy.cherryPick.title(commit?.shortSha ?? '')}
      body={copy.cherryPick.body(branch)}
      extra={state?.dirty ? <Warning>{copy.dirty}</Warning> : undefined}
      confirm={copy.cherryPick.confirm}
      cancel={copy.cancel}
      onConfirm={() => !state?.dirty && !pending && commit && onConfirm(commit.sha)}
      onClose={onClose}
    />
  );
}

function CheckoutDialog({
  repoId,
  commit,
  pending,
  onClose,
  onConfirm
}: DialogProps & { onConfirm: (sha: string) => void }) {
  const state = useDirty(repoId, commit?.sha ?? '', commit !== null);
  return (
    <ConfirmDialog
      open={commit !== null}
      title={copy.checkout.title(commit?.shortSha ?? '')}
      body={copy.checkout.body}
      extra={state?.dirty ? <Warning>{copy.dirty}</Warning> : undefined}
      confirm={copy.checkout.confirm}
      cancel={copy.cancel}
      onConfirm={() => !state?.dirty && !pending && commit && onConfirm(commit.sha)}
      onClose={onClose}
    />
  );
}

function BranchDialog({
  repoId,
  commit,
  pending,
  onClose,
  onConfirm
}: DialogProps & { onConfirm: (sha: string, name: string) => void }) {
  const [name, setName] = useState('');
  const state = useDirty(repoId, commit?.sha ?? '', commit !== null);
  // Starting where HEAD is moves no files, so uncommitted work is no problem then.
  const blocked = Boolean(state?.dirty && !state.head);
  const submit = () => commit && name.trim() && !blocked && !pending && onConfirm(commit.sha, name);
  return (
    <Dialog
      open={commit !== null}
      onOpenChange={(open) => {
        if (open) return;
        setName('');
        onClose();
      }}
    >
      <DialogContent showCloseButton={false} className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{copy.branch.title}</DialogTitle>
          <DialogDescription>{copy.branch.body(commit?.shortSha ?? '')}</DialogDescription>
        </DialogHeader>
        <label className='flex flex-col gap-1 text-[13px]'>
          {copy.branch.name}
          <Input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && submit()}
            placeholder={copy.branch.placeholder}
            className='font-mono'
          />
        </label>
        {blocked && <Warning>{copy.dirty}</Warning>}
        <DialogFooter>
          <Button variant='ghost' onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button disabled={!name.trim() || blocked || pending} onClick={submit}>
            {copy.branch.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const RESET_BODY: Record<ResetMode, string> = {
  soft: copy.reset.softBody,
  mixed: copy.reset.mixedBody,
  hard: copy.reset.hardBody
};

/**
 * Reset takes two kinds of care. A hard reset needs a ticked box, because it throws work away. A
 * reset that drops pushed commits asks a second time on its own page, because others may have them.
 */
function ResetDialog({
  repoId,
  commit,
  initialMode,
  pending,
  onClose,
  onConfirm
}: DialogProps & {
  initialMode: ResetMode;
  onConfirm: (sha: string, mode: ResetMode, allowPushed: boolean, discard: boolean) => void;
}) {
  const [mode, setMode] = useState<ResetMode>(initialMode);
  const [understood, setUnderstood] = useState(false);
  const [askedPushed, setAskedPushed] = useState(false);
  const sha = commit?.sha ?? '';
  const { data: preview, isPending } = useQuery({
    ...resetPreviewQuery(repoId, sha),
    enabled: commit !== null
  });
  const hard = mode === 'hard';
  const losesWork = hard && (preview?.dirty ?? false);
  const ready =
    preview !== undefined &&
    preview.onBranch &&
    preview.dropped > 0 &&
    (!hard || understood) &&
    !pending;
  const go = () => preview && onConfirm(sha, mode, preview.pushed > 0, hard && preview.dirty);
  const confirm = () =>
    preview && preview.pushed > 0 && !askedPushed ? setAskedPushed(true) : go();
  const finish = () => {
    setAskedPushed(false);
    onClose();
  };
  if (commit && askedPushed && preview) {
    return (
      <ConfirmDialog
        open
        destructive
        title={copy.reset.pushedTitle}
        body={copy.reset.pushedBody(preview.pushed)}
        confirm={copy.reset.pushedConfirm}
        cancel={copy.reset.back}
        onConfirm={go}
        onClose={() => setAskedPushed(false)}
      />
    );
  }
  return (
    <Dialog open={commit !== null} onOpenChange={(open) => !open && finish()}>
      <DialogContent showCloseButton={false} className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{copy.reset.title(commit?.shortSha ?? '')}</DialogTitle>
          <DialogDescription>{RESET_BODY[mode]}</DialogDescription>
        </DialogHeader>
        <Segmented
          value={mode}
          onChange={(next) => {
            setMode(next);
            setUnderstood(false);
          }}
          options={[
            { value: 'soft', label: copy.reset.soft },
            { value: 'mixed', label: copy.reset.mixed },
            { value: 'hard', label: copy.reset.hard }
          ]}
        />
        <Notes>
          {isPending && <p>{copy.checking}</p>}
          {preview && !preview.onBranch && <Warning>{copy.reset.offBranch}</Warning>}
          {preview?.onBranch && <p>{copy.reset.dropped(preview.dropped)}</p>}
          {losesWork && <Warning>{copy.reset.lostChanges}</Warning>}
          {hard && (
            <Checkbox checked={understood} onChange={setUnderstood} label={copy.reset.understand} />
          )}
        </Notes>
        <DialogFooter>
          <Button variant='ghost' onClick={finish}>
            {copy.cancel}
          </Button>
          <Button variant={hard ? 'destructive' : 'default'} disabled={!ready} onClick={confirm}>
            {hard ? copy.reset.confirmHard : copy.reset.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CompareDialog({
  repoId,
  commit,
  onClose
}: {
  repoId: number;
  commit: LogCommit | null;
  onClose: () => void;
}) {
  const [diffStyle] = useSetting('diffStyle');
  const sha = commit?.sha ?? '';
  const { data: patch, isPending } = useQuery({
    ...comparePatchQuery(repoId, sha),
    enabled: commit !== null
  });
  const group = `compare-${sha}`;
  const files = usePatchFiles(patch);
  const lsp = useLsp({ source: { kind: 'local', repoId }, gitRef: 'HEAD', group, files });
  return (
    <Dialog open={commit !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='flex h-[80vh] flex-col gap-3 sm:max-w-5xl'>
        <DialogHeader>
          <DialogTitle>{copy.compare.title(commit?.shortSha ?? '')}</DialogTitle>
          <DialogDescription>{copy.compare.body}</DialogDescription>
        </DialogHeader>
        <div className='min-h-0 flex-1 overflow-y-auto rounded-lg ring-1 ring-line'>
          {isPending && (
            <p className='p-4 text-[13px] text-foreground-subtle'>{copy.compare.loading}</p>
          )}
          {patch !== undefined && patch.trim() === '' && (
            <p className='p-4 text-[13px] text-foreground-subtle'>{copy.compare.empty}</p>
          )}
          {patch && <PatchView patch={patch} group={group} diffStyle={diffStyle} lsp={lsp} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
