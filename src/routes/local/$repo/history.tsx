import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { graphQuery } from '@/lib/queries';

import { CommitPane } from './-components/commit-pane';
import { HistoryPanel } from './-components/history-panel';
import { RepoSplit } from './-components/repo-split';

type Search = { sha?: string };

export const Route = createFileRoute('/local/$repo/history')({
  validateSearch: (search): Search => ({
    sha: typeof search.sha === 'string' ? search.sha : undefined
  }),
  component: HistoryPage
});

function HistoryPage() {
  const repoId = Number(Route.useParams().repo);
  const { sha } = Route.useSearch();
  const { data: graph } = useQuery(graphQuery(repoId));
  // With nothing picked, show the commit you are on, so the pane is never empty.
  const head = graph?.rows.find((row) => row.refs.some((ref) => ref.kind === 'head'));
  const shown = sha ?? head?.sha ?? graph?.rows[0]?.sha;
  return (
    <RepoSplit repoId={repoId} list={<HistoryPanel repoId={repoId} sha={shown} />}>
      <CommitPane repoId={repoId} sha={shown} />
    </RepoSplit>
  );
}
