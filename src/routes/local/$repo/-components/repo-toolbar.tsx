import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { openPath } from '@tauri-apps/plugin-opener';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  FaCheck,
  FaChevronDown,
  FaCodeBranch,
  FaEllipsisH,
  FaPlus,
  FaRegArrowAltCircleUp,
  FaTrash
} from 'react-icons/fa';

import { EditorIcon } from '@/components/global/editor-icon';
import { Private } from '@/components/global/private';
import { toast } from '@/components/global/toaster';
import { BranchTodoBadge } from '@/components/personal/branch-todos';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { openCreatePr } from '@/hooks/use-create-pr';
import { openHandover } from '@/hooks/use-handover';
import { useOpenInEditor } from '@/hooks/use-open-in-editor';
import { useRemoteLink } from '@/hooks/use-remote-link';
import { isDirtySwitchError, useRepoActions } from '@/hooks/use-repo-actions';
import { useSetting } from '@/hooks/use-setting';
import { isRunning, useGitRun } from '@/lib/git-runs';
import { commands, describeError, type Branch } from '@/lib/ipc';
import { branchesQuery, localReposQuery, statusQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';
import { useShortcuts } from '@/lib/shortcuts';

import { COPY, PR_COPY, WORK_COPY } from '@/constants';

import { DiffStyleToggle } from './diff-style-toggle';
import { LinkedChips } from './linked-chips';
import { NewBranchDialog } from './new-branch-dialog';

type ConfirmProps = {
  open: boolean;
  title: string;
  body: string;
  confirm: string;
  cancel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

function ConfirmDialog({
  open,
  title,
  body,
  confirm,
  cancel,
  destructive,
  onConfirm,
  onClose
}: ConfirmProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant='ghost' onClick={onClose}>
            {cancel}
          </Button>
          <Button variant={destructive ? 'destructive' : 'default'} onClick={onConfirm}>
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BranchRow({
  branch,
  onSwitch,
  onDelete,
  onCreatePr
}: {
  branch: Branch;
  onSwitch: () => void;
  onDelete?: () => void;
  onCreatePr?: () => void;
}) {
  return (
    <CommandItem value={branch.name} onSelect={onSwitch} className='group/branch gap-2'>
      <span className='grid w-3 shrink-0 place-items-center text-foreground'>
        {branch.current && <FaCheck size={10} />}
      </span>
      <span className='min-w-0 flex-1 truncate'>
        <Private kind='branch'>{branch.name}</Private>
      </span>
      {onCreatePr && (
        <button
          type='button'
          aria-label={PR_COPY.fromBranchMenu}
          data-tip={PR_COPY.fromBranchMenu}
          onClick={(event) => {
            event.stopPropagation();
            onCreatePr();
          }}
          className='hidden size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground group-hover/branch:grid'
        >
          <FaRegArrowAltCircleUp size={10} />
        </button>
      )}
      {onDelete && (
        <button
          type='button'
          aria-label={COPY.localRepo.toolbar.deleteBranch}
          data-tip={COPY.localRepo.toolbar.deleteBranch}
          onClick={(event) => {
            event.stopPropagation();
            onDelete();
          }}
          className='hidden size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-negative group-hover/branch:grid'
        >
          <FaTrash size={9} />
        </button>
      )}
    </CommandItem>
  );
}

function BranchPicker({ repoId }: { repoId: number }) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [stashFor, setStashFor] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [confirmDestructive] = useSetting('confirmDestructive');
  const { showError } = useShellActions();
  const { data: status } = useQuery(statusQuery(repoId));
  const { data: branches = [] } = useQuery(branchesQuery(repoId));
  const { switchBranch, stashAndSwitch, createBranch, deleteBranch } = useRepoActions(repoId);
  // The Ask before destructive actions setting turns the question off.
  const requestDelete = (name: string) =>
    confirmDestructive ? setDeleting(name) : deleteBranch.mutate(name);
  const label = status ? (status.branch ?? COPY.localRepo.toolbar.detached) : '…';
  const local = branches.filter((branch) => !branch.remoteOnly);
  const remote = branches.filter((branch) => branch.remoteOnly);

  const switchTo = (name: string) => {
    setOpen(false);
    switchBranch.mutate(name, {
      onError: (error) =>
        isDirtySwitchError(error)
          ? setStashFor(name)
          : showError(COPY.localRepo.actionFailed, describeError(error))
    });
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          className='flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] transition-colors outline-none hover:bg-surface-2 aria-expanded:bg-surface-3'
          aria-label={COPY.localRepo.toolbar.currentBranch}
        >
          <FaCodeBranch size={12} className='text-foreground-subtle' />
          <span className='max-w-[220px] truncate font-medium'>
            <Private kind='branch'>{label}</Private>
          </span>
          <BranchTodoBadge repoId={repoId} />
          <FaChevronDown size={9} className='text-foreground-subtle' />
        </PopoverTrigger>
        <PopoverContent align='start' className='w-80 p-0'>
          <Command>
            <CommandInput placeholder={COPY.localRepo.toolbar.branchPlaceholder} />
            <CommandList className='max-h-80'>
              <CommandEmpty>{COPY.localRepo.toolbar.noBranches}</CommandEmpty>
              <CommandGroup heading={COPY.localRepo.toolbar.local}>
                {local.map((branch) => (
                  <BranchRow
                    key={branch.name}
                    branch={branch}
                    onSwitch={() => (branch.current ? setOpen(false) : switchTo(branch.name))}
                    onDelete={branch.current ? undefined : () => requestDelete(branch.name)}
                    onCreatePr={() => {
                      setOpen(false);
                      openCreatePr({ repoId, source: branch.name });
                    }}
                  />
                ))}
              </CommandGroup>
              {remote.length > 0 && (
                <CommandGroup heading={COPY.localRepo.toolbar.remote}>
                  {remote.map((branch) => (
                    <BranchRow
                      key={`remote:${branch.name}`}
                      branch={branch}
                      onSwitch={() => switchTo(branch.name)}
                    />
                  ))}
                </CommandGroup>
              )}
              <CommandSeparator />
              <CommandGroup>
                <CommandItem
                  value='__new-branch'
                  onSelect={() => {
                    setOpen(false);
                    setCreating(true);
                  }}
                  className='gap-2'
                >
                  <FaPlus size={10} className='w-3 text-foreground-subtle' />
                  {COPY.localRepo.toolbar.newBranch}
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <NewBranchDialog
        open={creating}
        from={status?.branch ?? undefined}
        onOpenChange={setCreating}
        onCreate={(name) => createBranch.mutate(name, { onSuccess: () => setCreating(false) })}
        pending={createBranch.isPending}
      />
      <ConfirmDialog
        open={stashFor !== null}
        title={COPY.localRepo.stash.title}
        body={COPY.localRepo.stash.body(stashFor ?? '')}
        confirm={COPY.localRepo.stash.confirm}
        cancel={COPY.localRepo.stash.cancel}
        onClose={() => setStashFor(null)}
        onConfirm={() => {
          if (stashFor) stashAndSwitch.mutate(stashFor);
          setStashFor(null);
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={COPY.localRepo.deleteBranchConfirm.title}
        body={COPY.localRepo.deleteBranchConfirm.body(deleting ?? '')}
        confirm={COPY.localRepo.deleteBranchConfirm.confirm}
        cancel={COPY.localRepo.deleteBranchConfirm.cancel}
        destructive
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) deleteBranch.mutate(deleting);
          setDeleting(null);
        }}
      />
    </>
  );
}

/** What the pull button shows and does. The button and its shortcut share it. */
function usePull(repoId: number) {
  const { data: status } = useQuery(statusQuery(repoId));
  const { pull, fetch } = useRepoActions(repoId);
  const gitRun = useGitRun(repoId);
  const pulling = pull.isPending || (isRunning(gitRun) && gitRun.run?.spec.op === 'pull');
  const behind = status?.behind ?? 0;
  const busy = pulling || fetch.isPending || isRunning(gitRun);
  const label = pulling
    ? COPY.localRepo.toolbar.pulling
    : fetch.isPending
      ? COPY.localRepo.toolbar.fetching
      : behind > 0
        ? `${COPY.localRepo.toolbar.pull} ${behind}`
        : COPY.localRepo.toolbar.fetch;
  const run = () => {
    if (busy || !status) return;
    if (behind > 0) pull.mutate(false);
    else fetch.mutate();
  };
  return { label, disabled: busy || !status, run };
}

/** What the push button shows and does. The button and its shortcut share it. */
function usePush(repoId: number) {
  const { data: status } = useQuery(statusQuery(repoId));
  const { push } = useRepoActions(repoId);
  const gitRun = useGitRun(repoId);
  const pushing = push.isPending || (isRunning(gitRun) && gitRun.run?.spec.op === 'push');
  const unpublished = status !== undefined && status.upstream === null && status.branch !== null;
  const ahead = status?.ahead ?? 0;
  const label = pushing
    ? COPY.localRepo.toolbar.pushing
    : unpublished
      ? COPY.localRepo.toolbar.publish
      : ahead > 0
        ? `${COPY.localRepo.toolbar.push} ${ahead}`
        : COPY.localRepo.toolbar.pushed;
  const nothing = !status || status.branch === null || (!unpublished && ahead === 0);
  const busy = pushing || isRunning(gitRun);
  // A branch with no upstream is published by the core, with `-u`, as the button does.
  const run = () => {
    if (busy) return;
    if (nothing) {
      toast(COPY.localRepo.toolbar.nothingToPush);
      return;
    }
    push.mutate({});
  };
  return { label, disabled: busy || nothing, run };
}

/** Pull when the branch is behind. Otherwise fetch. */
function PullButton({ repoId }: { repoId: number }) {
  const { label, disabled, run } = usePull(repoId);
  return (
    <Button variant='secondary' size='sm' disabled={disabled} onClick={run}>
      {label}
    </Button>
  );
}

function PushButton({ repoId }: { repoId: number }) {
  const { label, disabled, run } = usePush(repoId);
  return (
    <Button variant='secondary' size='sm' disabled={disabled} onClick={run}>
      {label}
    </Button>
  );
}

/**
 * Keys for the repo actions. They also work while the cursor is in the commit box. Ctrl or Cmd
 * with P never reaches the web view's print dialog, whatever the key is set to (see the native
 * menu block).
 */
function useRepoShortcuts(repoId: number) {
  const { keys } = useShortcuts();
  const push = usePush(repoId);
  const pull = usePull(repoId);
  const inFields = { preventDefault: true, enableOnFormTags: true, enableOnContentEditable: true };
  useHotkeys(keys('push'), push.run, inFields);
  useHotkeys(keys('pull'), pull.run, inFields);
  useHotkeys(
    keys('focusCommit'),
    () => document.querySelector<HTMLElement>('[data-commit-summary]')?.focus(),
    inFields
  );
}

/** The bar above the repo page: branch picker on the left, sync and view controls on the right. */
export function RepoToolbar({ repoId }: { repoId: number }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: repos } = useQuery(localReposQuery);
  const { openPullRequest } = useRepoActions(repoId);
  const repo = repos?.find((item) => item.id === repoId);
  const openInEditor = useOpenInEditor(repoId);
  const remote = useRemoteLink(repoId);
  const [editor] = useSetting('editor');
  const { data: status } = useQuery(statusQuery(repoId));
  const { keys, label } = useShortcuts();
  // The branch is on the host and has nothing left to push: a request is the next step.
  const published = status !== undefined && status.upstream !== null && status.ahead === 0;
  useHotkeys(keys('createPullRequest'), () => openCreatePr({ repoId }), {
    preventDefault: true
  });
  useRepoShortcuts(repoId);

  const remove = useMutation({
    mutationFn: () => commands.removeLocalRepo(repoId),
    onSuccess: async () => {
      await navigate({ to: '/inbox' });
      await queryClient.invalidateQueries({ queryKey: queryKeys.localRepos });
    }
  });

  return (
    <header className='flex h-11 shrink-0 items-center gap-2 px-3 edge-b'>
      <h1 className='max-w-[200px] truncate text-[13px] font-semibold' data-tip={repo?.path}>
        {repo?.name}
      </h1>
      <span className='text-foreground-subtle'>/</span>
      <BranchPicker repoId={repoId} />
      <LinkedChips repoId={repoId} />
      <span className='flex-1' />
      <DiffStyleToggle />
      <PullButton repoId={repoId} />
      <PushButton repoId={repoId} />
      <Button
        variant={published ? 'default' : 'secondary'}
        size='sm'
        data-tip={keys('createPullRequest') && label('createPullRequest')}
        onClick={() => openCreatePr({ repoId })}
      >
        {COPY.localRepo.toolbar.createPr}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={COPY.localRepo.more}
          className='grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors outline-none hover:bg-surface-2 hover:text-foreground'
        >
          <FaEllipsisH size={12} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end'>
          <DropdownMenuItem onClick={() => void openInEditor()}>
            <EditorIcon editor={editor === 'code' ? 'vscode' : editor} size={14} />
            {COPY.editorOpen.openIn(
              editor === 'custom' ? COPY.editorOpen.names.custom : COPY.editorOpen.names[editor]
            )}
          </DropdownMenuItem>
          {remote.url && <DropdownMenuItem onClick={remote.open}>{remote.label}</DropdownMenuItem>}
          <DropdownMenuItem
            disabled={openPullRequest.isPending}
            onClick={() => openPullRequest.mutate()}
          >
            {PR_COPY.openOnWeb}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!status?.branch}
            onClick={() =>
              status?.branch && openHandover({ kind: 'branch', repoId, branch: status.branch })
            }
          >
            {WORK_COPY.linked.handover}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => repo && void openPath(repo.path)}>
            {COPY.editorOpen.openFolder}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => repo && void navigator.clipboard.writeText(repo.path)}>
            {COPY.editorOpen.copyPath}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant='destructive' onClick={() => remove.mutate()}>
            {COPY.localRepo.remove}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
