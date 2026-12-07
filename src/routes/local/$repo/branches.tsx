import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { branchStatsQuery } from '@/lib/queries';

import { BranchPane } from './-components/branch-pane';
import { DEFAULT_BRANCH_LIMIT, type BranchOptions } from './-components/branch-sort';
import { BranchesPanel } from './-components/branches-panel';
import { RepoSplit } from './-components/repo-split';

type Search = { branch?: string };

export const Route = createFileRoute('/local/$repo/branches')({
  validateSearch: (search): Search => ({
    branch: typeof search.branch === 'string' ? search.branch : undefined
  }),
  component: BranchesPage
});

function BranchesPage() {
  const repoId = Number(Route.useParams().repo);
  const { branch } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [options, setOptions] = useState<BranchOptions>({
    sort: 'recent',
    hideMerged: false,
    hideRemote: true
  });
  const [limit, setLimit] = useState(DEFAULT_BRANCH_LIMIT);
  const { data: stats, isError } = useQuery(branchStatsQuery(repoId, limit, !options.hideRemote));
  const selected = stats?.branches.find((item) => item.fullRef === branch);
  return (
    <RepoSplit
      repoId={repoId}
      list={
        <BranchesPanel
          repoId={repoId}
          stats={stats}
          failed={isError}
          limit={limit}
          onShowMore={() => setLimit((current) => current + DEFAULT_BRANCH_LIMIT)}
          options={options}
          onOptions={setOptions}
          selected={branch}
          onSelect={(fullRef) => void navigate({ search: { branch: fullRef }, replace: true })}
        />
      }
    >
      <BranchPane repoId={repoId} branch={selected} detached={stats?.detached ?? false} />
    </RepoSplit>
  );
}
