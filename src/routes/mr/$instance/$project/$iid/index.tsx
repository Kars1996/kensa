import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { RequestNotes } from '@/components/personal/place-cards';
import { Button } from '@/components/ui/button';
import { hostWords } from '@/lib/host-words';
import { hostOf } from '@/lib/hosts';
import { instancesQuery, mergeRequestCommitsQuery, mergeRequestQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { Activity } from './-components/activity';
import { ApprovalBox } from './-components/approval-box';
import { AssigneesSection } from './-components/assignees-section';
import { ConflictBanner } from './-components/conflict-banner';
import { DescriptionEditor } from './-components/description-editor';
import { DetailsCard } from './-components/details-card';
import { LabelsSection } from './-components/labels-section';
import { LoadError, LoadWarnings } from './-components/load-error';
import { MergeBox } from './-components/merge-box';
import { MilestonePicker } from './-components/milestone-picker';
import {
  CommitsPanel,
  FlaggedPanel,
  PipelinePanel,
  SummaryPanel,
  WhatChangedPanel
} from './-components/overview-panels';
import { ReviewPanel } from './-components/review-panel';
import { ReviewersSection } from './-components/reviewers-section';
import { useWorkItemsAvailable, WorkItemsPanel } from './-components/work-items-panel';
import { useMergeRequestActions } from './-lib/use-merge-request-actions';

export const Route = createFileRoute('/mr/$instance/$project/$iid/')({
  component: OverviewPage
});

const DRAFT_PREFIX = /^\s*(draft|wip)\s*[:-]\s*/i;

function OverviewPage() {
  const params = Route.useParams();
  const instanceId = Number(params.instance);
  const projectId = Number(params.project);
  const iid = Number(params.iid);
  const { data, isError, error, refetch, isFetching } = useQuery(
    mergeRequestQuery(instanceId, projectId, iid)
  );
  const { data: commits } = useQuery(mergeRequestCommitsQuery(instanceId, projectId, iid));
  const { data: instances = [] } = useQuery(instancesQuery);
  const workItems = useWorkItemsAvailable(instanceId);
  const { update, approve, merge, rebase } = useMergeRequestActions(instanceId, projectId, iid);

  if (isError && !data) {
    return (
      <LoadError
        error={error}
        instanceId={instanceId}
        projectId={projectId}
        iid={iid}
        retrying={isFetching}
        onRetry={() => void refetch()}
      />
    );
  }
  if (!data) return <p className='p-6 text-[13px] text-foreground-subtle'>{COPY.mr.loading}</p>;

  const ids = { instanceId, projectId, iid, headSha: data.headSha };
  const host = hostOf(instances.find((item) => item.id === instanceId));
  const notesProps = {
    instanceId,
    projectId,
    iid,
    title: data.row.title,
    projectPath: data.row.projectPath,
    sourceBranch: data.row.sourceBranch,
    description: data.description
  };
  const open = data.state === 'opened';
  const draft = DRAFT_PREFIX.test(data.row.title) || data.row.draft;
  const toggleDraft = () =>
    update.mutate({
      title: draft ? data.row.title.replace(DRAFT_PREFIX, '') : `Draft: ${data.row.title}`
    });

  return (
    <div className='grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_340px] gap-8 overflow-y-auto px-6 py-5'>
      <div className='flex min-w-0 flex-col gap-5'>
        <LoadWarnings
          warnings={data.warnings}
          retrying={isFetching}
          onRetry={() => void refetch()}
        />
        {open && data.row.hasConflicts && <ConflictBanner row={data.row} />}
        <DescriptionEditor
          key={data.description}
          value={data.description}
          saving={update.isPending}
          instanceId={instanceId}
          projectId={projectId}
          iid={iid}
          projectPath={data.row.projectPath}
          author={data.row.author}
          createdAt={data.createdAt}
          commitCount={commits?.length}
          labels={data.labels}
          onSave={(description) => update.mutateAsync({ description })}
        />
        <RequestNotes {...notesProps} slot='below' />
        <SummaryPanel {...ids} />
        <ReviewPanel {...ids} />
        <FlaggedPanel {...ids} />
        <WhatChangedPanel {...ids} />
        <CommitsPanel {...ids} branch={data.row.sourceBranch} />
        <Activity context={{ instanceId, projectId, projectPath: data.row.projectPath, iid }} />
        <div className='flex gap-2'>
          {open && (
            <Button variant='secondary' size='sm' disabled={update.isPending} onClick={toggleDraft}>
              {draft ? COPY.mr.markReady : COPY.mr.markDraft}
            </Button>
          )}
          <Button
            variant='ghost'
            size='sm'
            disabled={update.isPending || data.state === 'merged'}
            onClick={() => update.mutate({ stateEvent: open ? 'close' : 'reopen' })}
          >
            {open ? hostWords(COPY.mr.close, host) : COPY.mr.reopen}
          </Button>
        </div>
      </div>
      <aside className='flex flex-col gap-5'>
        <RequestNotes {...notesProps} slot='side' />
        <PipelinePanel {...ids} />
        <MergeBox
          key={data.headSha}
          detail={data}
          merging={merge.isPending}
          rebasing={rebase.isPending}
          onRebase={() => rebase.mutate()}
          onMerge={(options) =>
            merge.mutate({
              squash: options.squash,
              rebase: options.rebase,
              removeSourceBranch: options.removeSourceBranch,
              whenPipelineSucceeds: options.whenPipelineSucceeds,
              commitMessage: options.commitMessage,
              sha: data.headSha
            })
          }
        />
        <ApprovalBox
          instanceId={instanceId}
          approvals={data.approvals}
          open={open}
          pending={approve.isPending}
          onApprove={(value) => approve.mutate(value)}
        />
        {workItems && <WorkItemsPanel instanceId={instanceId} projectId={projectId} iid={iid} />}
        <DetailsCard>
          {host.reviewers && <ReviewersSection {...ids} detail={data} host={host} />}
          {host.assignees && <AssigneesSection {...ids} detail={data} host={host} />}
          {host.labels && <LabelsSection {...ids} detail={data} host={host} />}
          {host.milestones && (
            <MilestonePicker
              instanceId={instanceId}
              projectId={projectId}
              milestone={data.milestone}
              onChange={(id) => update.mutate({ milestoneId: id })}
            />
          )}
        </DetailsCard>
      </aside>
    </div>
  );
}
