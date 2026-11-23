import { useMemo } from 'react';

import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import { FlagBadge } from '@/components/global/flag-badge';
import { useSetting } from '@/hooks/use-setting';
import { categoryOf, evaluateFlags, summarizePatch } from '@/lib/flags';
import { formatAge } from '@/lib/format';
import {
  mergeRequestCommitsQuery,
  mergeRequestPatchQuery,
  mergeRequestPipelineQuery
} from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

type Ids = { instanceId: number; projectId: number; iid: number; headSha: string };

const copy = COPY.mr.overview;

function Panel({
  title,
  aside,
  children
}: {
  title: string;
  aside?: string;
  children: React.ReactNode;
}) {
  return (
    <section className='flex flex-col gap-2.5 rounded-xl bg-well p-4 ring-1 ring-white/7'>
      <header className='flex items-baseline gap-2'>
        <h3 className='text-[13px] font-medium'>{title}</h3>
        {aside && <span className='text-xs text-foreground-subtle'>{aside}</span>}
      </header>
      {children}
    </section>
  );
}

/** The patch is read once per head commit, so this shares the request with the Changes tab. */
function usePatchSummary({ instanceId, projectId, iid, headSha }: Ids) {
  const { data: patch } = useQuery({
    ...mergeRequestPatchQuery(instanceId, projectId, iid, headSha),
    enabled: headSha !== ''
  });
  const [flagRules] = useSetting('flagRules');
  const [categories] = useSetting('fileCategories');
  return useMemo(() => {
    if (patch === undefined) return null;
    const files = summarizePatch(patch);
    const flags = evaluateFlags(flagRules, categories, files);
    const lines = { changes: 0, tests: 0, dependencies: 0, generated: 0, binaries: 0 };
    for (const file of files) {
      const id = categoryOf(categories, file.path)?.id;
      const key =
        id === 'tests' || id === 'dependencies' || id === 'generated' || id === 'binaries'
          ? id
          : 'changes';
      lines[key] += file.added + file.removed;
    }
    return {
      flags,
      lines,
      files: files.length,
      added: files.reduce((sum, file) => sum + file.added, 0),
      removed: files.reduce((sum, file) => sum + file.removed, 0)
    };
  }, [patch, flagRules, categories]);
}

/** The lines added and removed, for the header. It shares the patch request with the other panels. */
export function PatchTotals(props: Ids) {
  const summary = usePatchSummary(props);
  if (!summary) return null;
  return (
    <span className='shrink-0 font-mono text-xs'>
      <span className='text-positive'>+{summary.added}</span>{' '}
      <span className='text-negative'>−{summary.removed}</span>
    </span>
  );
}

/** The rules this change trips, each with the files that tripped it. */
export function FlaggedPanel(props: Ids) {
  const summary = usePatchSummary(props);
  if (!summary || summary.flags.length === 0) return null;
  return (
    <Panel title={copy.flagged} aside={copy.flaggedCount(summary.flags.length)}>
      <ul className='flex flex-col divide-y divide-white/6'>
        {summary.flags.map((flag) => (
          <li key={flag.rule.id} className='flex items-center gap-3 py-2 first:pt-0 last:pb-0'>
            <FlagBadge name={flag.rule.name} severity={flag.rule.severity} />
            <span className='min-w-0 flex-1 truncate font-mono text-xs text-foreground-muted'>
              {flag.files.map((path) => path.split('/').pop()).join(', ')}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const LINE_ROWS = ['changes', 'tests', 'dependencies', 'generated', 'binaries'] as const;

/** How many lines are real changes, and how many are tests, lockfiles and generated files. */
export function WhatChangedPanel(props: Ids) {
  const summary = usePatchSummary(props);
  if (!summary) return null;
  const total = LINE_ROWS.reduce((sum, key) => sum + summary.lines[key], 0);
  if (total === 0) return null;
  return (
    <Panel title={copy.whatChanged} aside={copy.filesAndLines(summary.files, total)}>
      <div className='flex h-1.5 overflow-hidden rounded-full bg-white/6'>
        {LINE_ROWS.map((key) => (
          <span
            key={key}
            style={{ width: `${(summary.lines[key] / total) * 100}%` }}
            className={cn(
              key === 'changes' && 'bg-info',
              key === 'tests' && 'bg-positive',
              key === 'dependencies' && 'bg-warning',
              key === 'generated' && 'bg-foreground-subtle',
              key === 'binaries' && 'bg-white/30'
            )}
          />
        ))}
      </div>
      <dl className='grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-[13px]'>
        {LINE_ROWS.filter((key) => summary.lines[key] > 0).map((key) => (
          <div key={key} className='contents'>
            <dt className='text-foreground-muted'>{copy.lineKinds[key]}</dt>
            <dd className='text-right tabular-nums'>{summary.lines[key]}</dd>
          </div>
        ))}
      </dl>
      <p className='text-xs leading-4 text-foreground-subtle'>{copy.hiddenByDefault}</p>
    </Panel>
  );
}

/** The commits of the merge request, newest last, with a link to the full tab. */
export function CommitsPanel({ instanceId, projectId, iid }: Ids) {
  const { data: commits = [] } = useQuery(mergeRequestCommitsQuery(instanceId, projectId, iid));
  if (commits.length === 0) return null;
  const params = {
    instance: String(instanceId),
    project: String(projectId),
    iid: String(iid)
  };
  return (
    <Panel title={copy.commits} aside={String(commits.length)}>
      <ul className='flex flex-col'>
        {commits.slice(0, 6).map((commit) => (
          <li key={commit.sha} className='flex items-center gap-2 py-1 text-[13px]'>
            <span className='min-w-0 flex-1 truncate'>{commit.title}</span>
            <span className='shrink-0 font-mono text-[11px] text-foreground-subtle'>
              {commit.shortSha}
            </span>
            <span className='w-9 shrink-0 text-right text-xs text-foreground-subtle'>
              {formatAge(Math.floor(Date.parse(commit.committedAt) / 1000))}
            </span>
          </li>
        ))}
      </ul>
      {commits.length > 6 && (
        <Link
          to='/mr/$instance/$project/$iid/commits'
          params={params}
          className='text-xs text-foreground-muted hover:text-foreground'
        >
          {copy.allCommits(commits.length)}
        </Link>
      )}
    </Panel>
  );
}

const STAGE_DOT: Record<string, string> = {
  success: 'bg-positive',
  failed: 'bg-negative',
  running: 'bg-info',
  pending: 'bg-warning',
  manual: 'bg-warning'
};

/** The pipeline as one chip per stage, coloured by the worst job in it. */
export function PipelinePanel({ instanceId, projectId, iid }: Ids) {
  const { data: pipeline } = useQuery(mergeRequestPipelineQuery(instanceId, projectId, iid));
  if (!pipeline) return null;
  const stages: Array<{ name: string; jobs: string[] }> = [];
  for (const job of pipeline.jobs) {
    const stage = stages.find((item) => item.name === job.stage);
    if (stage) stage.jobs.push(job.status);
    else stages.push({ name: job.stage, jobs: [job.status] });
  }
  const worst = (jobs: string[]) =>
    ['failed', 'running', 'pending', 'manual', 'success'].find((status) => jobs.includes(status)) ??
    'success';
  return (
    <Panel title={copy.pipeline} aside={`#${pipeline.id}`}>
      <div className='flex flex-wrap gap-1.5'>
        {stages.map((stage) => (
          <span
            key={stage.name}
            data-tip={copy.jobs(stage.jobs.length)}
            className='inline-flex h-6 items-center gap-1.5 rounded-md bg-white/5 px-2 text-xs'
          >
            <span
              className={cn(
                'size-1.5 rounded-full',
                STAGE_DOT[worst(stage.jobs)] ?? 'bg-foreground-subtle'
              )}
            />
            {stage.name}
          </span>
        ))}
      </div>
      <Link
        to='/mr/$instance/$project/$iid/pipeline'
        params={{ instance: String(instanceId), project: String(projectId), iid: String(iid) }}
        className='text-xs text-foreground-muted hover:text-foreground'
      >
        {copy.openPipeline}
      </Link>
    </Panel>
  );
}
