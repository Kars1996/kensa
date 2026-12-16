import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { branchStatsQuery } from '@/lib/queries';

import { BranchPane } from './-components/branch-pane';
import { PreviewPanel } from './-components/preview-panel';
import { RepoSplit } from './-components/repo-split';

export const Route = createFileRoute('/local/$repo/preview')({
  component: PreviewPage
});

// The current branch is always among the first branches, so a short list is enough.
const BRANCH_LIMIT = 100;

function PreviewPage() {
  const repoId = Number(Route.useParams().repo);
  const { data: stats } = useQuery(branchStatsQuery(repoId, BRANCH_LIMIT, false));
  const branch = stats?.branches.find((item) => item.current);
  return (
    <RepoSplit
      repoId={repoId}
      list={<PreviewPanel repoId={repoId} branch={branch} detached={stats?.detached ?? false} />}
    >
      <BranchPane repoId={repoId} branch={branch} detached={stats?.detached ?? false} />
    </RepoSplit>
  );
}
