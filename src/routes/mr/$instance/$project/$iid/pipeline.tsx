import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';

import { Markdown } from '@/components/global/markdown';
import { RowMenu } from '@/components/global/row-menu';
import { SparkLabel } from '@/components/global/spark-label';
import { Button } from '@/components/ui/button';
import { useAi } from '@/lib/ai';
import { hostWords } from '@/lib/host-words';
import { hostOf } from '@/lib/hosts';
import { commands, describeError, type PipelineJob } from '@/lib/ipc';
import { instancesQuery, mergeRequestPipelineQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';
import { cn } from '@/lib/utils';

import { AI_TOKENS, COPY } from '@/constants';

export const Route = createFileRoute('/mr/$instance/$project/$iid/pipeline')({
  component: PipelinePage
});

const copy = COPY.mr.pipelinePage;

const TONE: Record<string, string> = {
  success: 'bg-positive',
  failed: 'bg-negative',
  running: 'bg-info',
  pending: 'bg-warning',
  created: 'bg-foreground-subtle',
  canceled: 'bg-foreground-subtle',
  skipped: 'bg-foreground-subtle',
  manual: 'bg-warning'
};

const dot = (status: string) => TONE[status] ?? 'bg-foreground-subtle';

function seconds(value: number | null) {
  if (value === null) return '';
  return value >= 60
    ? `${Math.floor(value / 60)} m ${Math.round(value % 60)} s`
    : `${Math.round(value)} s`;
}

/** The log of one job, read when the job is opened. */
const JOB_SYSTEM = `You read the end of a failed CI job log for a code reviewer.
Say in at most five sentences of plain text what most likely broke, naming the failing test, command or file when the log shows one. If the log does not say, say so. Do not suggest approving or merging.`;

function JobLog({
  instanceId,
  projectId,
  job
}: {
  instanceId: number;
  projectId: number;
  job: PipelineJob;
}) {
  const ai = useAi();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const failed = job.status === 'failed';
  const explainKey = `job:${instanceId}:${projectId}:${job.id}`;
  const { buildId = null, logId = null } = job.build ?? {};
  const { data, isPending, isError } = useQuery({
    queryKey: ['job-log', instanceId, projectId, job.id, logId],
    queryFn: () => {
      if (!job.build) return commands.getJobLog(instanceId, projectId, job.id);
      if (buildId === null || logId === null) return '';
      return commands.getBuildLog(instanceId, projectId, buildId, logId);
    },
    staleTime: 10_000
  });
  const explained = ai.cached(explainKey);
  const explain = async () => {
    setBusy(true);
    setProblem(null);
    try {
      // The end of a log is where a failure is, so only the last part is sent.
      const tail = (data ?? '').slice(-8000);
      ai.remember(
        explainKey,
        await ai.complete(JOB_SYSTEM, `Job: ${job.name}\n\nLog end:\n${tail}`, AI_TOKENS.jobs)
      );
    } catch (failure) {
      setProblem(describeError(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      {failed && ai.on('jobs') && (
        <div className='flex flex-col gap-2 bg-inset px-4 py-3 edge-b'>
          {explained ? (
            <>
              <SparkLabel onDismiss={() => ai.forget(explainKey)}>
                {copy.explainedBy(ai.model)}
              </SparkLabel>
              <Markdown
                source={explained}
                instanceId={instanceId}
                projectId={projectId}
                projectPath=''
                className='text-[13.5px] leading-5 text-foreground'
              />
            </>
          ) : (
            <div className='flex items-center gap-3'>
              <Button
                variant='secondary'
                size='sm'
                disabled={busy || data === undefined}
                onClick={() => void explain()}
              >
                {busy ? copy.explaining : copy.explain}
              </Button>
              {problem && <span className='text-xs text-negative'>{problem}</span>}
            </div>
          )}
        </div>
      )}
      <pre className='max-h-[420px] overflow-auto bg-inset px-4 py-3 font-mono text-[11.5px] leading-[18px] whitespace-pre-wrap text-foreground-muted'>
        {isPending ? copy.loadingLog : isError ? copy.logFailed : data || copy.emptyLog}
      </pre>
    </div>
  );
}

/** The button that queues each Azure DevOps build of a stage again, once it is not running. */
function RunBuild({
  jobs,
  disabled,
  onRun
}: {
  jobs: PipelineJob[];
  disabled: boolean;
  onRun: (checkId: string) => void;
}) {
  const checks = new Map<string, PipelineJob>();
  for (const job of jobs) if (job.build) checks.set(job.build.checkId, job);
  return [...checks].map(([checkId, job]) => {
    const started = job.build?.buildId != null;
    const busy = jobs.some(
      (item) =>
        item.build?.checkId === checkId && (item.status === 'running' || item.status === 'pending')
    );
    if (started && busy) return null;
    const label = started ? copy.runAgain : copy.runBuild;
    return (
      <button
        key={checkId}
        type='button'
        disabled={disabled}
        onClick={() => onRun(checkId)}
        className='h-6 rounded-md px-2 text-xs text-foreground-muted transition-colors hover:bg-surface-3 hover:text-foreground'
      >
        {checks.size > 1 ? `${label}: ${job.name}` : label}
      </button>
    );
  });
}

/** The latest pipeline: its status, then the jobs grouped by stage. */
function PipelinePage() {
  const params = Route.useParams();
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const [openJob, setOpenJob] = useState<number | null>(null);
  const { data: instances = [] } = useQuery(instancesQuery);
  const host = hostOf(instances.find((item) => item.id === Number(params.instance)));
  const instanceId = Number(params.instance);
  const projectId = Number(params.project);
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.mergeRequestPipeline(instanceId, projectId, Number(params.iid))
    });
  const retryAll = useMutation({
    mutationFn: (pipelineId: number) => commands.retryPipeline(instanceId, projectId, pipelineId),
    onSuccess: refresh,
    onError: (error) => showError(copy.retryFailed, describeError(error))
  });
  const retryOne = useMutation({
    mutationFn: ({ jobId, manual }: { jobId: number; manual: boolean }) =>
      commands.retryJob(instanceId, projectId, jobId, manual),
    onSuccess: refresh,
    onError: (error) => showError(copy.retryFailed, describeError(error))
  });
  const runCheck = useMutation({
    mutationFn: (checkId: string) => commands.runCheck(instanceId, projectId, checkId),
    onSuccess: refresh,
    onError: (error) => showError(copy.runFailed, describeError(error))
  });
  const { data: pipeline, isPending } = useQuery(
    mergeRequestPipelineQuery(Number(params.instance), Number(params.project), Number(params.iid))
  );
  const { data: findings = [] } = useQuery({
    queryKey: ['pipeline-findings', Number(params.instance), Number(params.project), pipeline?.id],
    queryFn: () =>
      commands.getPipelineFindings(
        Number(params.instance),
        Number(params.project),
        pipeline?.id ?? 0
      ),
    enabled: Boolean(pipeline) && host.jobControls,
    staleTime: 60_000
  });
  if (isPending) return <p className='p-6 text-[13px] text-foreground-subtle'>{COPY.mr.loading}</p>;
  if (!pipeline)
    return <p className='p-6 text-[13px] text-foreground-subtle'>{hostWords(copy.none, host)}</p>;

  // Stages keep the order GitLab gives the jobs in.
  const stages: Array<{ name: string; jobs: typeof pipeline.jobs }> = [];
  for (const job of pipeline.jobs) {
    const stage = stages.find((item) => item.name === job.stage);
    if (stage) stage.jobs.push(job);
    else stages.push({ name: job.stage, jobs: [job] });
  }
  const hasLog = (job: PipelineJob) =>
    host.jobControls || (job.build?.buildId && !pipeline.buildsLocked);
  return (
    <div className='min-h-0 flex-1 overflow-y-auto px-6 py-4'>
      <div className='mx-auto flex max-w-[860px] flex-col gap-5'>
        <div className='flex items-center gap-3'>
          <span className={cn('size-2.5 rounded-full', dot(pipeline.status))} />
          <h2 className='text-base font-semibold'>
            {hostWords(copy.title, host)} #{pipeline.id}
          </h2>
          <span className='text-sm text-foreground-muted'>{pipeline.status}</span>
          <span className='flex-1' />
          {host.jobControls && pipeline.jobs.some((job) => job.status === 'failed') && (
            <Button
              variant='secondary'
              size='sm'
              disabled={retryAll.isPending}
              onClick={() => retryAll.mutate(pipeline.id)}
            >
              {copy.retryFailed}
            </Button>
          )}
          <button
            type='button'
            onClick={() => void openUrl(pipeline.webUrl)}
            className='h-7 rounded-md px-2.5 text-xs text-foreground-muted transition-colors hover:bg-surface-2 hover:text-foreground'
          >
            {hostWords(copy.open, host)}
          </button>
        </div>
        {findings.length > 0 && (
          <section>
            <h3 className='mb-1.5 text-xs font-medium text-foreground-subtle'>
              {copy.findings(findings.length)}
            </h3>
            <ul className='overflow-hidden rounded-xl bg-well ring-1 ring-line'>
              {findings.map((finding, index) => (
                <li
                  key={`${finding.job}:${finding.file}:${finding.line}:${index}`}
                  className='flex items-center gap-3 border-b border-line-subtle px-3 py-2 last:border-b-0'
                >
                  <span
                    className={cn(
                      'shrink-0 rounded-md px-1.5 py-px text-[11px]',
                      finding.severity === 'critical' || finding.severity === 'high'
                        ? 'bg-negative/14 text-negative'
                        : finding.severity === 'medium'
                          ? 'bg-warning/14 text-warning'
                          : 'bg-surface-3 text-foreground-muted'
                    )}
                  >
                    {finding.severity}
                  </span>
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate text-[13px]'>{finding.title}</span>
                    {finding.file && (
                      <span className='block truncate font-mono text-xs text-foreground-subtle'>
                        {finding.file}
                        {finding.line ? `:${finding.line}` : ''}
                      </span>
                    )}
                  </span>
                  {finding.file && (
                    <Link
                      to='/mr/$instance/$project/$iid/changes'
                      params={{
                        instance: params.instance,
                        project: params.project,
                        iid: params.iid
                      }}
                      search={{ file: finding.file }}
                      className='shrink-0 text-xs text-foreground-muted hover:text-foreground'
                    >
                      {copy.showInDiff}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {pipeline.buildsLocked && (
          <p className='text-[13px] text-foreground-muted'>{copy.buildsLocked}</p>
        )}
        {stages.map((stage) => (
          <section key={stage.name}>
            <div className='mb-1.5 flex h-6 items-center'>
              <h3 className='flex-1 text-xs font-medium text-foreground-subtle'>{stage.name}</h3>
              <RunBuild
                jobs={stage.jobs}
                disabled={runCheck.isPending}
                onRun={(checkId) => runCheck.mutate(checkId)}
              />
            </div>
            <ul className='overflow-hidden rounded-xl bg-well ring-1 ring-line'>
              {stage.jobs.map((job) => (
                <RowMenu
                  key={job.id}
                  items={() => [
                    ...(job.webUrl
                      ? [
                          { label: COPY.menus.openJob, onSelect: () => void openUrl(job.webUrl) },
                          {
                            label: COPY.menus.copyLink,
                            onSelect: () => void navigator.clipboard.writeText(job.webUrl)
                          }
                        ]
                      : []),
                    {
                      label: COPY.menus.copyName,
                      onSelect: () => void navigator.clipboard.writeText(job.name)
                    }
                  ]}
                >
                  <li className='border-b border-line-subtle last:border-b-0'>
                    <div className='flex items-center transition-colors hover:bg-surface-1'>
                      <button
                        type='button'
                        disabled={!hasLog(job) && !job.webUrl}
                        onClick={() =>
                          hasLog(job)
                            ? setOpenJob(openJob === job.id ? null : job.id)
                            : void openUrl(job.webUrl)
                        }
                        aria-expanded={hasLog(job) ? openJob === job.id : undefined}
                        className='flex h-9 min-w-0 flex-1 items-center gap-3 px-3 text-left'
                      >
                        <span className={cn('size-2 rounded-full', dot(job.status))} />
                        <span className='min-w-0 flex-1 truncate text-[13px]'>{job.name}</span>
                        <span className='text-xs text-foreground-subtle'>{job.status}</span>
                        <span className='w-16 text-right text-xs text-foreground-subtle tabular-nums'>
                          {seconds(job.durationSecs)}
                        </span>
                      </button>
                      {host.jobControls &&
                        ['failed', 'canceled', 'success', 'manual'].includes(job.status) && (
                          <button
                            type='button'
                            disabled={retryOne.isPending}
                            onClick={() =>
                              retryOne.mutate({ jobId: job.id, manual: job.status === 'manual' })
                            }
                            className='mr-2 h-6 rounded-md px-2 text-xs text-foreground-muted hover:bg-surface-3 hover:text-foreground'
                          >
                            {job.status === 'manual' ? copy.start : copy.retryJob}
                          </button>
                        )}
                    </div>
                    {openJob === job.id && (
                      <JobLog instanceId={instanceId} projectId={projectId} job={job} />
                    )}
                  </li>
                </RowMenu>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
