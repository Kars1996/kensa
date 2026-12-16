import { useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { open as pickFolder } from '@tauri-apps/plugin-dialog';

import { CloneDialog } from '@/components/global/clone-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { openCreatePr } from '@/hooks/use-create-pr';
import { useSetting } from '@/hooks/use-setting';
import type { Issue } from '@/lib/bindings.gen';
import { commands } from '@/lib/ipc';
import { useIssueFixtures, useIssueInstances } from '@/lib/issues-queries/core';
import { localReposQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';

import { COPY } from '@/constants';

/**
 * The local clone that belongs to an issue's project. Azure DevOps names a repository with its
 * project, and a project's first repository carries the project's name, so that is the one asked
 * for. A folder the user pointed at before wins when nothing is found by its remote.
 */
function useIssueRepo(issue: Pick<Issue, 'instanceId' | 'project'>) {
  const fixtures = useIssueFixtures();
  const { instances } = useIssueInstances();
  const [links, setLinks] = useSetting('projectRepoLinks');
  const { data: repos = [] } = useQuery(localReposQuery);
  const instance = instances.find((item) => item.id === issue.instanceId);
  const host = instance ? new URL(instance.baseUrl).host : '';
  const path = `${issue.project}/${issue.project}`;
  const match = useQuery({
    queryKey: ['local-match', host, path],
    queryFn: () => commands.matchLocalRepo(host, path),
    enabled: host !== '' && !fixtures,
    staleTime: 60_000
  });
  const linkKey = `${issue.instanceId}:${path}`;
  const linked = repos.find((repo) => repo.id === links[linkKey]) ?? null;
  // Sample issues have no real remote, so any clone stands in.
  const repo = match.data ?? linked ?? (fixtures ? (repos[0] ?? null) : null);
  const cloneUrl = instance
    ? `${instance.baseUrl}/${encodeURIComponent(issue.project)}/_git/${encodeURIComponent(issue.project)}`
    : '';
  return {
    repo,
    cloneUrl,
    pending: match.isPending && !fixtures,
    setLink: (id: number) => setLinks({ ...links, [linkKey]: id })
  };
}

/** "Create pull request" for an issue: opens the dialog on a clone of the project, or helps find one. */
export function CreatePrButton({ issue }: { issue: Issue }) {
  const copy = COPY.issues.requests;
  const client = useQueryClient();
  const { repo, cloneUrl, setLink } = useIssueRepo(issue);
  const [missing, setMissing] = useState(false);
  const [cloning, setCloning] = useState(false);

  const start = () => {
    if (repo) openCreatePr({ repoId: repo.id, workItemId: issue.id });
    else setMissing(true);
  };
  const locate = async () => {
    const folder = await pickFolder({ directory: true });
    if (typeof folder !== 'string') return;
    const added = await commands.addLocalRepo(folder);
    setLink(added.id);
    void client.invalidateQueries({ queryKey: queryKeys.localRepos });
    void client.invalidateQueries({ queryKey: ['local-match'] });
    setMissing(false);
    openCreatePr({ repoId: added.id, workItemId: issue.id });
  };
  return (
    <>
      <Button
        variant='ghost'
        size='sm'
        data-tip={copy.createHint}
        onClick={start}
        className='h-6 px-2 text-xs'
      >
        {copy.create}
      </Button>
      <Dialog open={missing} onOpenChange={setMissing}>
        <DialogContent className='sm:max-w-md'>
          <DialogHeader>
            <DialogTitle>{copy.create}</DialogTitle>
            <DialogDescription>{copy.noClone}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setMissing(false)}>
              {COPY.issues.create.cancel}
            </Button>
            <Button
              variant='secondary'
              onClick={() => {
                setMissing(false);
                setCloning(true);
              }}
            >
              {copy.clone}
            </Button>
            <Button onClick={() => void locate()}>{copy.locate}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <CloneDialog open={cloning} onOpenChange={setCloning} initialUrl={cloneUrl} />
    </>
  );
}
