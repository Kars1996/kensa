import { useEffect, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createFileRoute,
  Link,
  Outlet,
  useRouterState,
  type ErrorComponentProps
} from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import {
  FaCheck,
  FaChevronRight,
  FaCodeBranch,
  FaExternalLinkAlt,
  FaRegCopy
} from 'react-icons/fa';

import { Private, usePrivateText } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
import { WorkButtons } from '@/components/global/work-buttons';
import { Input } from '@/components/ui/input';
import { useCopied } from '@/hooks/use-copied';
import { useRefMark } from '@/hooks/use-ref-mark';
import { hostWords } from '@/lib/host-words';
import { hostOf } from '@/lib/hosts';
import { markRead } from '@/lib/notify';
import { instancesQuery, mergeRequestCommitsQuery, mergeRequestQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { CONFLICT_COPY, COPY } from '@/constants';

import { LoadError } from './-components/load-error';
import { PatchTotals } from './-components/patch-totals';
import { RefreshButton } from './-components/refresh-button';
import { RequestReviewButton } from './-components/request-review';
import { SubmitReview } from './-components/submit-review';
import { useAutoOpenConflicts } from './-lib/use-conflict-auto-open';
import { useGuideOnOpen } from './-lib/use-guide-on-open';
import { useMergeRequestActions } from './-lib/use-merge-request-actions';

export const Route = createFileRoute('/mr/$instance/$project/$iid')({
  // Start the requests and return. The header paints first and the details fill in. Each query
  // answers for itself: one that fails shows its own error where it is read, and never stops the page.
  loader: ({ context, params }) => {
    const ids = [Number(params.instance), Number(params.project), Number(params.iid)] as const;
    void Promise.allSettled([
      context.queryClient.prefetchQuery(mergeRequestQuery(...ids)),
      context.queryClient.prefetchQuery(mergeRequestCommitsQuery(...ids))
    ]);
  },
  component: MergeRequestLayout,
  errorComponent: MergeRequestRouteError
});

/** A drawing or routing error inside the page. It shows the reason, not a blank window. */
function MergeRequestRouteError({ error, reset }: ErrorComponentProps) {
  const params = Route.useParams();
  return (
    <LoadError
      error={error}
      instanceId={Number(params.instance)}
      projectId={Number(params.project)}
      iid={Number(params.iid)}
      retrying={false}
      onRetry={reset}
    />
  );
}

// The same tab pill as the design's merge request header.
const TAB_CLASS = cn(
  'inline-flex h-[30px] items-center gap-[7px] rounded-[9px] px-3 text-[13.5px] font-medium text-foreground-muted transition-colors @max-4xl:px-2',
  'hover:bg-white/4 hover:text-foreground',
  '[&.active]:bg-secondary [&.active]:text-foreground [&.active]:shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
);

const ICON_BUTTON =
  'grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/6 hover:text-foreground';

function Count({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return null;
  return (
    <span className='text-xs font-normal text-foreground-subtle tabular-nums @max-4xl:hidden'>
      {value}
    </span>
  );
}

function MergeRequestLayout() {
  const params = Route.useParams();
  const queryClient = useQueryClient();
  // Looking at a request clears its red dot.
  useEffect(() => {
    markRead(queryClient, [`${params.instance}:${params.project}:${params.iid}`]);
  }, [queryClient, params.instance, params.project, params.iid]);
  const onConflicts = useRouterState({
    select: (state) => state.location.pathname.endsWith('/conflicts')
  });
  const instanceId = Number(params.instance);
  const projectId = Number(params.project);
  const iid = Number(params.iid);
  const { data } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  useAutoOpenConflicts(params, data?.row.hasConflicts === true && data.state === 'opened');
  const { data: instances = [] } = useQuery(instancesQuery);
  const refMark = useRefMark();
  const privateText = usePrivateText();
  const { data: commits } = useQuery(mergeRequestCommitsQuery(instanceId, projectId, iid));
  const row = data?.row;
  useGuideOnOpen(instanceId, projectId, iid, data?.headSha ?? '');
  const host = hostOf(instances.find((item) => item.id === instanceId));
  const { update } = useMergeRequestActions(instanceId, projectId, iid);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [copied, copyTo] = useCopied();
  const startEditing = () => {
    if (!row) return;
    setTitleDraft(row.title);
    setEditingTitle(true);
  };
  const copyLink = () => {
    if (!row) return;
    copyTo(row.webUrl);
  };
  const [group, ...rest] = (row?.projectPath ?? '').split('/').reverse();
  const projectName = group ?? '';
  const namespace = rest.reverse().join(' / ');
  return (
    <div className='@container flex min-h-0 flex-1 flex-col'>
      <header className='flex h-[52px] shrink-0 items-center gap-2.5 px-5 shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
        <span className='inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-[7px] bg-[#1F1F1D] px-2 text-xs text-foreground shadow-[inset_0_0_0_1px_rgba(255,255,255,.08)] @max-4xl:hidden'>
          <span className={cn('size-1.5 rounded-full', host.dot)} />
          {host.label}
        </span>
        <Link
          to='/inbox'
          data-tip={COPY.mr.back}
          className='min-w-10 shrink-[9999] truncate text-[13px] text-foreground-subtle transition-colors hover:text-foreground'
        >
          <Private kind='path'>
            {namespace && <span className='@max-5xl:hidden'>{namespace} / </span>}
            {projectName || '…'}
          </Private>
        </Link>
        <FaChevronRight size={9} className='shrink-0 text-foreground-subtle' />
        <RowMenu
          className='min-w-0'
          items={() => [
            { label: COPY.mr.editTitle, hidden: !row, onSelect: startEditing },
            {
              label: COPY.menus.copyTitle,
              hidden: !row,
              onSelect: () => row && void navigator.clipboard.writeText(row.title)
            },
            { label: COPY.menus.copyLink, hidden: !row, onSelect: copyLink },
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
                if (event.key === 'Enter' && titleDraft.trim() && titleDraft.trim() !== row.title) {
                  update.mutate({ title: titleDraft.trim() });
                  setEditingTitle(false);
                } else if (event.key === 'Enter') {
                  setEditingTitle(false);
                }
              }}
              onBlur={() => setEditingTitle(false)}
              className='h-8 min-w-[320px] text-[14.5px] font-semibold'
            />
          ) : (
            <h1
              onDoubleClick={startEditing}
              data-tip={row ? COPY.mr.editTitleHint : undefined}
              className='truncate text-[14.5px] font-semibold'
            >
              {row ? <Private kind='title'>{row.title}</Private> : COPY.mr.loading}
            </h1>
          )}
        </RowMenu>
        {data && (
          <span className='contents @max-5xl:hidden'>
            <PatchTotals
              instanceId={instanceId}
              projectId={projectId}
              iid={iid}
              headSha={data.headSha}
            />
          </span>
        )}
        <span className='flex-1' />
        {row && (
          <>
            <span className='shrink-0 font-mono text-[12.5px] text-foreground-muted'>
              {refMark(instanceId, row.iid)}
            </span>
            <span
              data-tip={`${privateText('branch', row.sourceBranch)} → ${privateText('branch', row.targetBranch)}`}
              className='inline-flex h-[26px] min-w-28 shrink-[9999] items-center gap-1.5 rounded-[7px] bg-[#1C1C1A] px-2 font-mono text-xs text-[#C9C7C1] shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]'
            >
              <FaCodeBranch size={10} className='shrink-0' />
              <span className='truncate'>
                <Private kind='branch'>{row.sourceBranch}</Private>
              </span>
              <span className='text-foreground-subtle'>→</span>
              <span className='max-w-[50%] shrink-0 truncate'>
                <Private kind='branch'>{row.targetBranch}</Private>
              </span>
            </span>
            <WorkButtons
              target={{
                kind: 'request',
                instanceId,
                projectId,
                iid,
                projectPath: row.projectPath,
                sourceBranch: row.sourceBranch,
                title: row.title
              }}
              subject={{ kind: 'request', instanceId, projectId, iid }}
            />
            <RefreshButton instanceId={instanceId} projectId={projectId} iid={iid} />
            <button
              type='button'
              onClick={copyLink}
              data-tip={copied ? COPY.mr.linkCopied : COPY.menus.copyLink}
              aria-label={COPY.menus.copyLink}
              className={ICON_BUTTON}
            >
              {copied ? <FaCheck size={12} className='text-positive' /> : <FaRegCopy size={13} />}
            </button>
            <button
              type='button'
              onClick={() => void openUrl(row.webUrl)}
              data-tip={COPY.mr.openOnHost(host.label)}
              aria-label={COPY.mr.openInGitlab}
              className={ICON_BUTTON}
            >
              <FaExternalLinkAlt size={12} />
            </button>
          </>
        )}
      </header>
      <nav className='flex h-[52px] shrink-0 items-center gap-1 px-4 shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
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
          to='/mr/$instance/$project/$iid/guide'
          params={params}
          activeProps={{ className: 'active' }}
          className={TAB_CLASS}
        >
          {COPY.mr.tabs.guide}
          <Count value={commits?.length} />
        </Link>
        <Link
          to='/mr/$instance/$project/$iid/changes'
          params={params}
          activeProps={{ className: 'active' }}
          className={TAB_CLASS}
        >
          {COPY.mr.tabs.changes}
          <Count value={data?.filesChanged} />
        </Link>
        <Link
          to='/mr/$instance/$project/$iid/commits'
          params={params}
          activeProps={{ className: 'active' }}
          className={TAB_CLASS}
        >
          {COPY.mr.tabs.commits}
          <Count value={commits?.length} />
        </Link>
        <Link
          to='/mr/$instance/$project/$iid/pipeline'
          params={params}
          activeProps={{ className: 'active' }}
          className={TAB_CLASS}
        >
          {hostWords(COPY.mr.tabs.pipeline, host)}
        </Link>
        {(row?.hasConflicts || onConflicts) && (
          <Link
            to='/mr/$instance/$project/$iid/conflicts'
            params={params}
            activeProps={{ className: 'active' }}
            className={TAB_CLASS}
          >
            {CONFLICT_COPY.tab}
            {row?.hasConflicts && (
              <span
                role='img'
                aria-label={CONFLICT_COPY.tabWarning}
                data-tip={CONFLICT_COPY.tabWarning}
                className='size-1.5 rounded-full bg-warning'
              />
            )}
          </Link>
        )}
        <span className='flex-1' />
        {row && (
          <div className='flex items-center gap-2'>
            <RequestReviewButton instanceId={instanceId} projectId={projectId} iid={iid} />
            <SubmitReview instanceId={instanceId} projectId={projectId} iid={iid} />
          </div>
        )}
      </nav>
      <Outlet />
    </div>
  );
}
