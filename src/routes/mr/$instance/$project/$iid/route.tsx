import { useEffect, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';

import { RowMenu } from '@/components/global/row-menu';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMergeRequestActions } from '@/hooks/use-merge-request-actions';
import { markRead } from '@/lib/notify';
import { mergeRequestQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { PatchTotals } from './-components/overview-panels';
import { SubmitReview } from './-components/submit-review';

export const Route = createFileRoute('/mr/$instance/$project/$iid')({
  // Start the request and return. The header paints first and the details fill in.
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(
      mergeRequestQuery(Number(params.instance), Number(params.project), Number(params.iid))
    );
  },
  component: MergeRequestLayout
});

// The same tab pill as the design's merge request header.
const TAB_CLASS = cn(
  'inline-flex h-[30px] items-center rounded-[9px] px-3 text-[13.5px] font-medium text-foreground-muted transition-colors',
  'hover:bg-white/4 hover:text-foreground',
  '[&.active]:bg-secondary [&.active]:text-foreground [&.active]:shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
);

function MergeRequestLayout() {
  const params = Route.useParams();
  const queryClient = useQueryClient();
  // Looking at a request clears its red dot.
  useEffect(() => {
    markRead(queryClient, [`${params.instance}:${params.project}:${params.iid}`]);
  }, [queryClient, params.instance, params.project, params.iid]);
  const { data } = useQuery(
    mergeRequestQuery(Number(params.instance), Number(params.project), Number(params.iid))
  );
  const row = data?.row;
  const { update } = useMergeRequestActions(
    Number(params.instance),
    Number(params.project),
    Number(params.iid)
  );
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <header className='flex shrink-0 flex-col gap-1 px-5 pt-3 pb-2'>
        <div className='flex items-center gap-2 text-xs text-foreground-subtle'>
          <Link to='/inbox' className='transition-colors hover:text-foreground'>
            {COPY.mr.back}
          </Link>
          <span>/</span>
          <span className='font-mono'>{row ? `${row.projectPath} !${row.iid}` : '…'}</span>
        </div>
        <div className='flex items-center gap-3'>
          <RowMenu
            className='min-w-0 flex-1'
            items={() => [
              {
                label: COPY.mr.editTitle,
                hidden: !row,
                onSelect: () => {
                  if (!row) return;
                  setTitleDraft(row.title);
                  setEditingTitle(true);
                }
              },
              {
                label: COPY.menus.copyTitle,
                hidden: !row,
                onSelect: () => row && void navigator.clipboard.writeText(row.title)
              },
              {
                label: COPY.menus.copyLink,
                hidden: !row,
                onSelect: () => row && void navigator.clipboard.writeText(row.webUrl)
              },
              {
                label: COPY.menus.openWeb,
                hidden: !row,
                onSelect: () => row && void openUrl(row.webUrl)
              }
            ]}
          >
            {editingTitle && row ? (
              <Input
                autoFocus
                value={titleDraft}
                onChange={(event) => setTitleDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setEditingTitle(false);
                  if (
                    event.key === 'Enter' &&
                    titleDraft.trim() &&
                    titleDraft.trim() !== row.title
                  ) {
                    update.mutate({ title: titleDraft.trim() });
                    setEditingTitle(false);
                  } else if (event.key === 'Enter') {
                    setEditingTitle(false);
                  }
                }}
                onBlur={() => setEditingTitle(false)}
                className='h-9 text-[17px] font-semibold'
              />
            ) : (
              <h1
                onDoubleClick={() => {
                  if (!row) return;
                  setTitleDraft(row.title);
                  setEditingTitle(true);
                }}
                data-tip={row ? COPY.mr.editTitleHint : undefined}
                className='truncate text-[17px] font-semibold tracking-tight'
              >
                {row?.title ?? COPY.mr.loading}
              </h1>
            )}
          </RowMenu>
          {row && (
            <span className='shrink-0 rounded-md bg-[#1c1c1a] px-2 py-1 font-mono text-xs text-foreground-muted ring-1 ring-white/7'>
              {COPY.mr.branches(row.sourceBranch, row.targetBranch)}
            </span>
          )}
          {data && (
            <PatchTotals
              instanceId={Number(params.instance)}
              projectId={Number(params.project)}
              iid={Number(params.iid)}
              headSha={data.headSha}
            />
          )}
          {row && (
            <SubmitReview
              instanceId={Number(params.instance)}
              projectId={Number(params.project)}
              iid={Number(params.iid)}
            />
          )}
          {row && (
            <Button variant='secondary' size='sm' onClick={() => void openUrl(row.webUrl)}>
              {COPY.mr.openInGitlab}
            </Button>
          )}
        </div>
      </header>
      <nav className='flex h-12 shrink-0 items-center gap-1 px-4 shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
        <Link
          to='/mr/$instance/$project/$iid'
          params={params}
          activeOptions={{ exact: true }}
          activeProps={{ className: 'active' }}
          className={TAB_CLASS}
        >
          {COPY.mr.tabs.overview}
        </Link>
        <Link
          to='/mr/$instance/$project/$iid/changes'
          params={params}
          activeProps={{ className: 'active' }}
          className={TAB_CLASS}
        >
          {COPY.mr.tabs.changes}
        </Link>
        <Link
          to='/mr/$instance/$project/$iid/commits'
          params={params}
          activeProps={{ className: 'active' }}
          className={TAB_CLASS}
        >
          {COPY.mr.tabs.commits}
        </Link>
        <Link
          to='/mr/$instance/$project/$iid/pipeline'
          params={params}
          activeProps={{ className: 'active' }}
          className={TAB_CLASS}
        >
          {COPY.mr.tabs.pipeline}
        </Link>
      </nav>
      <Outlet />
    </div>
  );
}
