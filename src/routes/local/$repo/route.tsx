import { useEffect } from 'react';

import { createFileRoute, Outlet } from '@tanstack/react-router';

import { commands } from '@/lib/ipc';
import { localReposQuery, prefetchOverview } from '@/lib/queries';

import { RepoToolbar } from './-components/repo-toolbar';

export const Route = createFileRoute('/local/$repo')({
  // Start the data requests and return at once. The page paints first and fills in.
  loader: ({ context, params }) => {
    const repoId = Number(params.repo);
    const { queryClient } = context;
    void queryClient.prefetchQuery(localReposQuery);
    void queryClient.prefetchQuery(prefetchOverview(repoId));
  },
  component: LocalRepoLayout
});

function LocalRepoLayout() {
  const repoId = Number(Route.useParams().repo);
  // Tell the core to watch this repo's git folder. It emits `repo:changed` on commits and staging.
  useEffect(() => {
    void commands.watchRepo(repoId);
    return () => {
      void commands.unwatchRepo(repoId);
    };
  }, [repoId]);
  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <RepoToolbar repoId={repoId} />
      <Outlet />
    </div>
  );
}
