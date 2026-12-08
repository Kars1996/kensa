import type { BranchStat } from '@/lib/ipc';

export const DEFAULT_BRANCH_LIMIT = 100;

export type BranchSort = 'recent' | 'changes' | 'ahead';

export type BranchOptions = { sort: BranchSort; hideMerged: boolean; hideRemote: boolean };

/** The branches after the filters, in the chosen order. The sort is stable, so ties stay newest first. */
export function arrangeBranches(branches: BranchStat[], options: BranchOptions): BranchStat[] {
  const shown = branches.filter(
    (item) => !(options.hideMerged && item.merged) && !(options.hideRemote && item.remote)
  );
  const key = (item: BranchStat) => {
    if (options.sort === 'changes') return item.added + item.removed;
    if (options.sort === 'ahead') return item.ahead;
    return item.lastCommitAt ?? 0;
  };
  return [...shown].sort((a, b) => key(b) - key(a));
}
