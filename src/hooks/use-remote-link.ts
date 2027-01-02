import { queryOptions, useQuery } from '@tanstack/react-query';
import { openUrl } from '@tauri-apps/plugin-opener';

import { commands } from '@/lib/ipc';

import { COPY } from '@/constants';

export const repoWebUrlQuery = (repoId: number) =>
  queryOptions({
    queryKey: ['repo-web-url', repoId],
    queryFn: () => commands.getRepoWebUrl(repoId),
    staleTime: 5 * 60 * 1000
  });

/** The web page of a local repo's remote, and a label that names the host. `url` is null with no remote. */
export function useRemoteLink(repoId: number) {
  const { data: url = null } = useQuery(repoWebUrlQuery(repoId));
  const label = url?.includes('github')
    ? COPY.editorOpen.openOnGithub
    : url?.includes('gitlab')
      ? COPY.editorOpen.openOnGitlab
      : COPY.editorOpen.openOnRemote;
  return { url, label, open: () => url && void openUrl(url) };
}
