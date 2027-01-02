import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { FaCodeBranch, FaRegCircle } from 'react-icons/fa';

import { useRefMark } from '@/hooks/use-ref-mark';
import { commands } from '@/lib/ipc';
import { mentionedWorkItems } from '@/lib/issues-model';
import { statusQuery } from '@/lib/queries';
import { branchWorkItemIds } from '@/lib/work-items';

import { WORK_COPY } from '@/constants';

const copy = WORK_COPY.linked;
const CHIP =
  'inline-flex h-6 max-w-[220px] min-w-14 items-center gap-1.5 rounded-full bg-surface-2 px-2.5 text-[11.5px] text-foreground-muted ring-1 ring-line transition-colors hover:bg-surface-3 hover:text-foreground';
/** Work items shown beside the branch. A branch rarely names more. */
const MAX_ITEMS = 3;

/**
 * The way back from a branch: the requests that carry it and the work items it names, each a
 * click away in Kensa. Requests come from the saved inbox, so this works offline.
 */
export function LinkedChips({ repoId }: { repoId: number }) {
  const navigate = useNavigate();
  const refMark = useRefMark();
  const { data: status } = useQuery(statusQuery(repoId));
  const branch = status?.branch ?? null;
  const { data: requests = [] } = useQuery({
    queryKey: ['linked-branch', repoId, branch],
    queryFn: () => commands.linkedForBranch(repoId, branch ?? ''),
    enabled: branch !== null,
    staleTime: 15_000
  });
  const { data: place } = useQuery({
    queryKey: ['repo-work-items', repoId],
    queryFn: () => commands.getRepoWorkItems(repoId),
    staleTime: 60_000
  });
  // The branch name comes first, then the titles of its requests, as in a commit message.
  const ids = [
    ...new Set([
      ...branchWorkItemIds(branch),
      ...requests.flatMap((request) => mentionedWorkItems(request.title))
    ])
  ].slice(0, MAX_ITEMS);
  const items = place ? ids : [];
  if (requests.length === 0 && items.length === 0) return null;
  return (
    <div
      className='flex min-w-0 shrink-[9999] items-center gap-1.5 overflow-hidden p-px @max-4xl:shrink-0'
      aria-label={copy.label}
    >
      <span className='shrink-0 text-xs text-foreground-subtle @max-4xl:hidden'>{copy.label}</span>
      {requests.map((request) => (
        <button
          key={`${request.instanceId}:${request.iid}`}
          type='button'
          className={CHIP}
          data-tip={`${copy.openRequest}: ${request.title}`}
          onClick={() =>
            void navigate({
              to: '/mr/$instance/$project/$iid',
              params: {
                instance: String(request.instanceId),
                project: String(request.projectId),
                iid: String(request.iid)
              }
            })
          }
        >
          <FaCodeBranch size={9} className='shrink-0' />
          <span className='truncate'>
            {refMark(request.instanceId, request.iid)}
            <span className='@max-4xl:hidden'> {request.title}</span>
          </span>
        </button>
      ))}
      {items.map((id) => (
        <button
          key={id}
          type='button'
          className={CHIP}
          data-tip={copy.openIssue}
          onClick={() =>
            void navigate({
              to: '/issues/$instance/$id',
              params: { instance: String(place?.instanceId ?? 0), id: String(id) }
            })
          }
        >
          <FaRegCircle size={9} className='shrink-0' />#{id}
        </button>
      ))}
    </div>
  );
}
