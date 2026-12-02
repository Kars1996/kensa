import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { Private } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
import { formatWhen } from '@/lib/format';
import { toUnixSeconds } from '@/lib/people';
import { mergeRequestCommitsQuery } from '@/lib/queries';

import { COPY } from '@/constants';

export const Route = createFileRoute('/mr/$instance/$project/$iid/commits')({
  component: CommitsPage
});

/** The commits of the merge request, the first one made first. */
function CommitsPage() {
  const params = Route.useParams();
  const { data: commits = [], isPending } = useQuery(
    mergeRequestCommitsQuery(Number(params.instance), Number(params.project), Number(params.iid))
  );
  if (isPending) return <p className='p-6 text-[13px] text-foreground-subtle'>{COPY.mr.loading}</p>;
  return (
    <div className='min-h-0 flex-1 overflow-y-auto px-6 py-4'>
      <ol className='mx-auto flex max-w-[860px] flex-col'>
        {commits.map((commit, index) => (
          <RowMenu
            key={commit.sha}
            items={() => [
              {
                label: COPY.menus.copyHash,
                onSelect: () => void navigator.clipboard.writeText(commit.sha)
              },
              {
                label: COPY.menus.copyMessage,
                onSelect: () => void navigator.clipboard.writeText(commit.title)
              }
            ]}
          >
            <li className='flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-surface-1'>
              <span className='w-6 text-right text-xs text-foreground-subtle tabular-nums'>
                {index + 1}
              </span>
              <span className='min-w-0 flex-1 truncate text-[13.5px]'>
                <Private kind='branch'>{commit.title}</Private>
              </span>
              <span className='text-xs text-foreground-subtle'>
                <Private kind='name'>{commit.authorName}</Private>
              </span>
              <span className='w-12 text-right text-xs text-foreground-subtle tabular-nums'>
                {formatWhen(toUnixSeconds(commit.committedAt))}
              </span>
              <button
                type='button'
                data-tip={COPY.mr.commitList.copySha}
                onClick={() => void navigator.clipboard.writeText(commit.sha)}
                className='rounded bg-secondary px-1.5 py-px font-mono text-[11px] text-foreground-muted transition-colors hover:text-foreground'
              >
                {commit.shortSha}
              </button>
            </li>
          </RowMenu>
        ))}
      </ol>
    </div>
  );
}
