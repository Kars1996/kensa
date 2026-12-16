import { useCallback, useMemo } from 'react';

import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { logQuery } from '@/lib/queries';

import { CommitPane } from './-components/commit-pane';
import { HistoryPanel } from './-components/history-panel';
import { RepoSplit } from './-components/repo-split';
import { parseFilterSearch, toFilter, type FilterSearch } from './-lib/history-filter';

type Search = FilterSearch & { sha?: string };

export const Route = createFileRoute('/local/$repo/history')({
  validateSearch: (search): Search => ({
    sha: typeof search.sha === 'string' ? search.sha : undefined,
    ...parseFilterSearch(search)
  }),
  component: HistoryPage
});

function HistoryPage() {
  const repoId = Number(Route.useParams().repo);
  const { sha, q, author, path, since, until, scope } = Route.useSearch();
  const navigate = Route.useNavigate();
  const filterSearch = useMemo<FilterSearch>(
    () => ({ q, author, path, since, until, scope }),
    [q, author, path, since, until, scope]
  );
  const filter = useMemo(() => toFilter(filterSearch), [filterSearch]);
  const { data: page } = useQuery(logQuery(repoId, 200, filter));
  // The filter lives in the URL, so back and forward walk through the searches.
  const changeFilter = useCallback(
    (next: FilterSearch) => void navigate({ search: { sha, ...next }, replace: true }),
    [navigate, sha]
  );
  // With nothing picked, show the commit you are on, so the pane is never empty.
  const head = page?.commits.find((row) => row.refs.some((ref) => ref.kind === 'head'));
  const shown = sha ?? head?.sha ?? page?.commits[0]?.sha;
  return (
    <RepoSplit
      repoId={repoId}
      list={
        <HistoryPanel
          repoId={repoId}
          sha={shown}
          filterSearch={filterSearch}
          onFilterChange={changeFilter}
        />
      }
    >
      <CommitPane repoId={repoId} sha={shown} />
    </RepoSplit>
  );
}
