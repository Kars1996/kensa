import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { Button } from '@/components/ui/button';
import { useMergeRequestActions } from '@/hooks/use-merge-request-actions';
import { hostOf } from '@/lib/hosts';
import { instancesQuery, mergeRequestCommitsQuery, mergeRequestQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { Activity } from './-components/activity';
import { ApprovalBox } from './-components/approval-box';
import { DescriptionEditor } from './-components/description-editor';
import { MergeBox } from './-components/merge-box';
import {
  CommitsPanel,
  FlaggedPanel,
  PipelinePanel,
  SummaryPanel,
  WhatChangedPanel
} from './-components/overview-panels';
import { LabelsPicker, MilestonePicker, PeoplePicker } from './-components/pickers';
import { ReviewPanel } from './-components/review-panel';
import { useWorkItemsAvailable, WorkItemsPanel } from './-components/work-items-panel';

export const Route = createFileRoute('/mr/$instance/$project/$iid/')({
  component: OverviewPage
});

const DRAFT_PREFIX = /^\s*(draft|wip)\s*[:-]\s*/i;

function OverviewPage() {
  const params = Route.useParams();
  const instanceId = Number(params.instance);
  const projectId = Number(params.project);
  const iid = Number(params.iid);
  const { data, isError } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const { data: commits } = useQuery(mergeRequestCommitsQuery(instanceId, projectId, iid));
  const { data: instances = [] } = useQuery(instancesQuery);
  const workItems = useWorkItemsAvailable(instanceId);
  const { update, rerequest, approve, merge, rebase } = useMergeRequestActions(
    instanceId,
    projectId,
    iid
  );

  if (isError) return <p className='p-6 text-[13px] text-negative'>{COPY.mr.loadFailed}</p>;
  if (!data) return <p className='p-6 text-[13px] text-foreground-subtle'>{COPY.mr.loading}</p>;

  const ids = { instanceId, projectId, iid, headSha: data.headSha };
  // GitHub has no pickers for people, labels or milestones that Kensa can drive yet.
  const host = hostOf(instances.find((item) => item.id === instanceId));
  const open = data.state === 'opened';
  const draft = DRAFT_PREFIX.test(data.row.title) || data.row.draft;
  const toggleDraft = () =>
    update.mutate({
      title: draft ? data.row.title.replace(DRAFT_PREFIX, '') : `Draft: ${data.row.title}`
    });

  return (
    <div className='grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_340px] gap-8 overflow-y-auto px-6 py-5'>
      <div className='flex min-w-0 flex-col gap-5'>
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
          onSave={(description) => update.mutate({ description })}
        />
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
            {open ? COPY.mr.close : COPY.mr.reopen}
          </Button>
        </div>
      </div>
      <aside className='flex flex-col gap-5'>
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
              sha: data.headSha
            })
          }
        />
        <ApprovalBox
          instanceId={instanceId}
          approvals={data.approvals}
          votes={data.reviewerVotes}
          open={open}
          pending={approve.isPending}
          onApprove={(value) => approve.mutate(value)}
          onRerequest={
            open && host.extraVotes ? (person) => rerequest.mutate(person.username) : undefined
          }
        />
        {workItems && <WorkItemsPanel instanceId={instanceId} projectId={projectId} iid={iid} />}
        {host.projectPickers && (
          <>
            <PeoplePicker
              title={COPY.mr.reviewers}
              instanceId={instanceId}
              projectId={projectId}
              people={data.reviewers}
              approvedBy={data.approvals?.approvedBy.map((person) => person.username)}
              onRerequest={(person) => rerequest.mutate(person.username)}
              onChange={(ids) => update.mutate({ reviewerIds: ids })}
            />
            <PeoplePicker
              title={COPY.mr.assignees}
              instanceId={instanceId}
              projectId={projectId}
              people={data.assignees}
              onChange={(ids) => update.mutate({ assigneeIds: ids })}
            />
            <LabelsPicker
              instanceId={instanceId}
              projectId={projectId}
              labels={data.labels}
              onChange={(labels) => update.mutate({ labels })}
            />
            <MilestonePicker
              instanceId={instanceId}
              projectId={projectId}
              milestone={data.milestone}
              onChange={(id) => update.mutate({ milestoneId: id })}
            />
          </>
        )}
      </aside>
    </div>
  );
}
