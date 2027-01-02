import { useCallback, useState } from 'react';

import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  FaCheck,
  FaChevronRight,
  FaEllipsisH,
  FaExternalLinkAlt,
  FaRegCopy,
  FaRegTrashAlt,
  FaSyncAlt
} from 'react-icons/fa';

import { Kbd } from '@/components/global/kbd';
import { WorkButtons } from '@/components/global/work-buttons';
import { IssueNotes } from '@/components/personal/place-cards';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useCopied } from '@/hooks/use-copied';
import { openCreateIssue } from '@/hooks/use-create-issue';
import { hostOf } from '@/lib/hosts';
import { describeError } from '@/lib/ipc';
import { savedAgeOf } from '@/lib/issues-model';
import { useIssueInstances } from '@/lib/issues-queries/core';
import { useAncestors, useIssueDetail } from '@/lib/issues-queries/detail';
import { useIssueActions } from '@/lib/issues-queries/mutations';
import { useShortcuts } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { useDeleteFlow } from '../-components/issue-delete';
import { SyncSlot } from '../-components/issue-list-status';
import { Breadcrumb } from '../-components/issue-parents';
import type { FieldPickerKind } from '../-components/issue-picker';
import { IssueActivity } from './-components/issue-activity';
import { Attachments, LinkedCommits, LinkedRequests, SubIssues } from './-components/issue-links';
import { IssueProperties } from './-components/issue-properties';
import { RelatedIssues } from './-components/issue-related';
import { IssueTexts } from './-components/issue-texts';

export const Route = createFileRoute('/issues/$instance/$id')({ component: IssuePage });

const ICON_BUTTON =
  'grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/6 hover:text-foreground';

function IssuePage() {
  const params = Route.useParams();
  const instanceId = Number(params.instance);
  const id = Number(params.id);
  const copy = COPY.issues.detail;
  const navigate = useNavigate();
  const { keys, label } = useShortcuts();
  const { instances } = useIssueInstances();
  const {
    data: detail,
    isPending,
    error,
    refetch,
    refresh,
    refreshing,
    refreshError
  } = useIssueDetail(instanceId, id);
  const { update, comment } = useIssueActions();
  const [picker, setPicker] = useState<FieldPickerKind | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState('');
  const [copied, copyTo] = useCopied<'link' | 'key'>();

  const issue = detail?.issue;
  const ancestors = useAncestors(detail?.parent);
  const host = hostOf(instances.find((instance) => instance.id === instanceId));
  const goBack = useCallback(() => void navigate({ to: '/issues' }), [navigate]);
  const deletion = useDeleteFlow(goBack);
  const idle = picker === null && !renaming && !deletion.open;
  const whenIdle = { enabled: Boolean(issue) && idle, preventDefault: true };
  const back = () => void navigate({ to: '/issues' });
  const open = (kind: FieldPickerKind) => () => setPicker(kind);
  const startRename = () => {
    if (!issue) return;
    setDraft(issue.title);
    setRenaming(true);
  };
  useHotkeys('esc', back, { enabled: idle });
  useHotkeys(keys('issueStatus'), open('status'), whenIdle);
  useHotkeys(keys('issueAssign'), open('assignee'), whenIdle);
  useHotkeys(keys('issuePriority'), open('priority'), whenIdle);
  useHotkeys(keys('issueLabels'), open('labels'), whenIdle);
  useHotkeys(keys('issueEdit'), startRename, whenIdle);
  useHotkeys(keys('issueCreate'), () => openCreateIssue({ instanceId }), whenIdle);
  useHotkeys(keys('issueRefresh'), () => void refresh(), whenIdle);
  useHotkeys(
    `${keys('issueDelete')},backspace`,
    () => issue && deletion.ask([issue], detail?.children ?? []),
    whenIdle
  );

  const copyText = (text: string, what: 'link' | 'key') => {
    copyTo(text, what);
  };
  // The copy on screen is a saved one when the host could not be asked, or it is old and being read.
  const fetchedAt = detail?.fetchedAt ?? null;
  const savedAge = savedAgeOf(fetchedAt);
  const finishRename = (keep: boolean) => {
    setRenaming(false);
    const next = draft.trim();
    if (keep && issue && next && next !== issue.title) {
      update.mutate({ issue, patch: { title: next }, change: { title: next } });
    }
  };

  if (error && !detail) {
    return (
      <div className='flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-center'>
        <h1 className='text-[17px] font-semibold tracking-tight'>{copy.loadFailed}</h1>
        <p className='max-w-sm text-[13px] leading-5 text-foreground-muted'>
          {describeError(error)}
        </p>
        <div className='flex gap-2'>
          <Button variant='secondary' onClick={() => void refetch()}>
            {COPY.issues.states.retry}
          </Button>
          <Button variant='ghost' nativeButton={false} render={<Link to='/issues' />}>
            {COPY.issues.back}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col motion-reduce:**:transition-none motion-reduce:**:animate-none'>
      {deletion.dialog}
      <header className='flex h-[52px] shrink-0 items-center gap-2.5 px-5 shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
        <span className='inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-[7px] bg-[#1F1F1D] px-2 text-xs text-foreground shadow-[inset_0_0_0_1px_rgba(255,255,255,.08)]'>
          <span className={cn('size-1.5 rounded-full', host.dot)} />
          {host.label}
        </span>
        <Link
          to='/issues'
          data-tip={`${COPY.issues.back} (Esc)`}
          className='shrink-0 text-[13px] text-foreground-subtle transition-colors hover:text-foreground'
        >
          {COPY.issues.title}
        </Link>
        <FaChevronRight size={9} className='shrink-0 text-foreground-subtle' />
        {issue ? (
          <>
            <span className='shrink-0 text-[13px] text-foreground-subtle'>{issue.project}</span>
            {ancestors.length > 0 && (
              <>
                <FaChevronRight size={9} className='shrink-0 text-foreground-subtle' />
                <Breadcrumb
                  chain={ancestors}
                  onOpen={(parent) =>
                    void navigate({
                      to: '/issues/$instance/$id',
                      params: { instance: String(parent.instanceId), id: String(parent.id) }
                    })
                  }
                />
                <span className='shrink-0 font-mono text-xs text-foreground-muted'>
                  {issue.key}
                </span>
              </>
            )}
          </>
        ) : (
          <Skeleton className='h-3 w-24 bg-white/6' />
        )}
        <span className='flex-1' />
        {issue && (
          <SyncSlot
            warn={Boolean(refreshError)}
            text={
              refreshing
                ? COPY.issues.sync.refreshing
                : refreshError
                  ? COPY.issues.sync.failed(savedAge ?? COPY.issues.justNow)
                  : savedAge !== null
                    ? COPY.issues.sync.saved(savedAge)
                    : COPY.issues.sync.fresh
            }
            tip={
              refreshError
                ? copy.refreshFailed
                : savedAge !== null
                  ? copy.savedAt(savedAge)
                  : undefined
            }
          />
        )}
        {issue && (
          <>
            <WorkButtons
              target={{
                kind: 'issue',
                instanceId,
                id,
                key: issue.key,
                title: issue.title,
                issueKind: issue.kind,
                project: issue.project
              }}
              subject={{ kind: 'issue', instanceId, id }}
            />
            <button
              type='button'
              onClick={() => void refresh()}
              disabled={refreshing}
              data-tip={`${COPY.issues.refresh} (${keys('issueRefresh').toUpperCase()})`}
              aria-label={COPY.issues.refresh}
              className={ICON_BUTTON}
            >
              <FaSyncAlt
                size={12}
                className={cn(refreshing && 'animate-spin motion-reduce:animate-none')}
              />
            </button>
            <button
              type='button'
              onClick={() => copyText(issue.key, 'key')}
              data-tip={copied === 'key' ? copy.copied : copy.copyKey}
              aria-label={copy.copyKey}
              className={cn(ICON_BUTTON, 'w-auto px-2 font-mono text-xs')}
            >
              {copied === 'key' ? <FaCheck size={12} className='text-positive' /> : issue.key}
            </button>
            <button
              type='button'
              onClick={() => copyText(issue.webUrl, 'link')}
              data-tip={copied === 'link' ? copy.copied : copy.copyLink}
              aria-label={copy.copyLink}
              className={ICON_BUTTON}
            >
              {copied === 'link' ? (
                <FaCheck size={12} className='text-positive' />
              ) : (
                <FaRegCopy size={13} />
              )}
            </button>
            <button
              type='button'
              onClick={() => void openUrl(issue.webUrl)}
              data-tip={COPY.mr.openOnHost(host.label)}
              aria-label={copy.openOnWeb}
              className={ICON_BUTTON}
            >
              <FaExternalLinkAlt size={12} />
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger aria-label={copy.more} className={ICON_BUTTON}>
                <FaEllipsisH size={12} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='w-52'>
                <DropdownMenuItem onClick={() => copyText(issue.webUrl, 'link')}>
                  {COPY.issues.row.copyLink}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void navigator.clipboard.writeText(issue.title)}>
                  {COPY.issues.row.copyTitle}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant='destructive'
                  className='justify-between'
                  onClick={() => deletion.ask([issue], detail?.children ?? [])}
                >
                  <span className='flex items-center gap-2'>
                    <FaRegTrashAlt size={11} />
                    {COPY.issues.row.delete}
                  </span>
                  <Kbd>{label('issueDelete')}</Kbd>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </header>
      <div className='flex min-h-0 flex-1'>
        <main className='min-w-0 flex-1 overflow-y-auto'>
          <div className='mx-auto flex max-w-[760px] flex-col gap-6 px-8 pt-7 pb-16'>
            {!issue || !detail ? (
              <DetailSkeleton pending={isPending} />
            ) : (
              <>
                {renaming ? (
                  <Input
                    autoFocus
                    aria-label={copy.editTitle}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onFocus={(event) => event.currentTarget.select()}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                      if (event.key === 'Escape') finishRename(false);
                      if (event.key === 'Enter') finishRename(true);
                    }}
                    onBlur={() => finishRename(true)}
                    className='h-11 text-[22px] font-semibold tracking-[-0.015em] md:text-[22px]'
                  />
                ) : (
                  <h1
                    onClick={startRename}
                    data-tip={copy.titleHint}
                    className='-mx-2 cursor-text rounded-lg px-2 py-1 text-[22px] leading-8 font-semibold tracking-[-0.015em] transition-colors hover:bg-white/4'
                  >
                    {issue.title}
                  </h1>
                )}
                <IssueTexts
                  detail={detail}
                  saving={update.isPending}
                  onSave={(patch) => update.mutateAsync({ issue, patch, change: {} })}
                />
                {detail.partial && (
                  <p role='status' className='text-[12.5px] text-foreground-subtle'>
                    {copy.partial} ·{' '}
                    <button
                      type='button'
                      onClick={() => void refresh()}
                      className='underline-offset-2 hover:text-foreground hover:underline'
                    >
                      {copy.retry}
                    </button>
                  </p>
                )}
                <SubIssues>{detail.children}</SubIssues>
                <RelatedIssues
                  issue={issue}
                  related={detail.related}
                  onPatch={(patch) => update.mutate({ issue, patch, change: {} })}
                />
                <LinkedRequests issue={issue} requests={detail.requests} />
                <LinkedCommits commits={detail.commits} />
                <Attachments files={detail.attachments} />
                <IssueActivity
                  detail={detail}
                  pending={comment.isPending}
                  onComment={(body) => comment.mutateAsync({ issue, body })}
                />
              </>
            )}
          </div>
        </main>
        {issue && detail ? (
          <IssueProperties
            issue={issue}
            parent={detail.parent}
            fields={detail.fields}
            open={picker}
            onOpen={setPicker}
            onPatch={(patch, change) => update.mutate({ issue, patch, change })}
          >
            <IssueNotes
              instanceId={issue.instanceId}
              id={issue.id}
              issueRef={issue.key}
              title={issue.title}
              requests={detail.requests}
            />
          </IssueProperties>
        ) : (
          <aside className='w-[280px] shrink-0 shadow-[inset_1px_0_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]' />
        )}
      </div>
    </div>
  );
}

function DetailSkeleton({ pending }: { pending: boolean }) {
  return (
    <div aria-busy={pending} className='flex flex-col gap-6'>
      <Skeleton className='h-8 w-2/3 bg-white/6' />
      <div className='flex flex-col gap-2.5'>
        <Skeleton className='h-3 w-full bg-white/6' />
        <Skeleton className='h-3 w-11/12 bg-white/6' />
        <Skeleton className='h-3 w-3/4 bg-white/6' />
      </div>
      <Skeleton className='h-28 w-full rounded-[14px] bg-white/6' />
    </div>
  );
}
