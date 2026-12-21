import { useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import { ConfirmDialog } from '@/components/global/confirm-dialog';
import { commands, describeError, type RemoteDeletePlan } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

const copy = COPY.localRepo.branches.remoteDelete;

/** Delete a remote branch after a confirm that shows the exact git command. */
export function useRemoteDelete(repoId: number) {
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const [plan, setPlan] = useState<RemoteDeletePlan | null>(null);

  // The core checks the branch first, so the current and the default branch never reach the dialog.
  async function request(name: string) {
    try {
      setPlan(await commands.planRemoteBranchDelete(repoId, name));
    } catch (error) {
      showError(COPY.localRepo.actionFailed, describeError(error));
    }
  }

  async function confirm(target: RemoteDeletePlan) {
    try {
      await commands.deleteRemoteBranch(repoId, `${target.remote}/${target.branch}`);
    } catch (error) {
      showError(COPY.localRepo.actionFailed, describeError(error));
    } finally {
      void queryClient.invalidateQueries({ queryKey: queryKeys.repo(repoId) });
    }
  }

  const dialog = (
    <ConfirmDialog
      open={plan !== null}
      title={copy.title}
      body={copy.body(plan ? `${plan.remote}/${plan.branch}` : '')}
      extra={
        <code className='block rounded-lg bg-well px-3 py-2 font-mono text-xs break-all ring-1 ring-line'>
          {plan?.command}
        </code>
      }
      confirm={copy.confirm}
      cancel={copy.cancel}
      destructive
      onClose={() => setPlan(null)}
      onConfirm={() => {
        if (plan) void confirm(plan);
        setPlan(null);
      }}
    />
  );
  return { request, dialog };
}
