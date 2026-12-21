import { useMemo, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { FaCheck, FaExclamation, FaRegFlag } from 'react-icons/fa';

import { Card } from '@/components/global/card';
import { Markdown } from '@/components/global/markdown';
import { Private } from '@/components/global/private';
import { SparkLabel } from '@/components/global/spark-label';
import { Button } from '@/components/ui/button';
import { useRecordFlagHits } from '@/hooks/use-flag-hits';
import { useSetting } from '@/hooks/use-setting';
import { useAi } from '@/lib/ai';
import { prepareDiff, skippedNote } from '@/lib/ai-input';
import {
  evaluateFlags,
  statKind,
  summarizePatch,
  type FileChange,
  type StatKind
} from '@/lib/flags';
import { formatWhen } from '@/lib/format';
import { hostWords } from '@/lib/host-words';
import { useHost } from '@/lib/hosts';
import { describeError } from '@/lib/ipc';
import { mrKeyOf } from '@/lib/keys';
import { fileNameOf } from '@/lib/paths';
import {
  mergeRequestCommitsQuery,
  mergeRequestPatchQuery,
  mergeRequestPipelineQuery,
  mergeRequestQuery
} from '@/lib/queries';
import { cn } from '@/lib/utils';

import { AI_TOKENS, COPY } from '@/constants';
import type { FlagSeverity } from '@/constants/flags';

type Ids = { instanceId: number; projectId: number; iid: number; headSha: string };

const copy = COPY.mr.overview;

const SEVERITY: Record<FlagSeverity, { color: string; label: string }> = {
  review: { color: 'var(--flag)', label: copy.severity.review },
  block: { color: 'var(--destructive)', label: copy.severity.block },
  'heads-up': { color: 'var(--warning)', label: copy.severity['heads-up'] }
};

/** The patch is read once per head commit, so this shares the request with the Changes tab. */
export function usePatchSummary({ instanceId, projectId, iid, headSha }: Ids) {
  const { data: patch } = useQuery({
    ...mergeRequestPatchQuery(instanceId, projectId, iid, headSha),
    enabled: headSha !== ''
  });
  const [flagRules] = useSetting('flagRules');
  const [categories] = useSetting('fileCategories');
  const summary = useMemo(() => {
    if (patch === undefined) return null;
    const files = summarizePatch(patch);
    const flags = evaluateFlags(flagRules, categories, files);
    const lines = { changes: 0, tests: 0, dependencies: 0, generated: 0, binaries: 0 };
    const empty = () => ({ files: 0, added: 0, removed: 0 });
    const byKind = {
      changes: empty(),
      tests: empty(),
      dependencies: empty(),
      generated: empty(),
      binaries: empty()
    };
    const items: Array<FileChange & { kind: StatKind }> = [];
    for (const file of files) {
      const key = statKind(categories, file.path);
      lines[key] += file.added + file.removed;
      byKind[key].files += 1;
      byKind[key].added += file.added;
      byKind[key].removed += file.removed;
      items.push({ ...file, kind: key });
    }
    return {
      flags,
      lines,
      byKind,
      items,
      files: files.length,
      added: files.reduce((sum, file) => sum + file.added, 0),
      removed: files.reduce((sum, file) => sum + file.removed, 0)
    };
  }, [patch, flagRules, categories]);
  useRecordFlagHits(
    mrKeyOf({ instanceId, projectId, iid }),
    summary ? summary.flags.map((flag) => flag.rule.id) : null
  );
  return summary;
}

function SeverityPill({ severity, count }: { severity: FlagSeverity; count: number }) {
  const { color, label } = SEVERITY[severity];
  return (
    <span
      style={{ background: `${color}1A`, color }}
      className='inline-flex h-[22px] items-center gap-1.5 rounded-[7px] px-2 text-xs'
    >
      <FaRegFlag size={10} />
      {count} {label}
    </span>
  );
}

const SUMMARY_SYSTEM = `You summarise a merge request for the person asked to review it.
Write exactly two sentences of plain text: what changed, then why, using the title, description, commits and diff. No lists, no praise, no advice to approve or reject.`;

/** Two sentences on what the merge request does, written by the user's model when they ask for it. */
export function SummaryPanel({ instanceId, projectId, iid, headSha }: Ids) {
  const ai = useAi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const { data: commits = [] } = useQuery(mergeRequestCommitsQuery(instanceId, projectId, iid));
  const { data: patch } = useQuery({
    ...mergeRequestPatchQuery(instanceId, projectId, iid, headSha),
    enabled: headSha !== '' && ai.on('summary')
  });
  const queryClient = useQueryClient();
  const prepared = useMemo(
    () => (patch ? prepareDiff(queryClient, patch) : null),
    [queryClient, patch]
  );
  if (!ai.on('summary')) return null;
  const key = `summary:${mrKeyOf({ instanceId, projectId, iid })}:${headSha}`;
  const text = ai.cached(key);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const answer = await ai.complete(
        SUMMARY_SYSTEM,
        [
          `Title: ${detail?.row.title ?? ''}`,
          `Description:\n${detail?.description || '(none)'}`,
          `Commits:\n${commits.map((commit) => commit.title).join('\n')}`,
          skippedNote(prepared?.skipped ?? []),
          `Diff:\n${prepared?.text ?? ''}`
        ].join('\n\n'),
        AI_TOKENS.summary
      );
      ai.remember(key, answer);
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      variant='plain'
      title={copy.summary}
      action={
        text ? (
          <SparkLabel onDismiss={() => ai.forget(key)}>{copy.writtenBy(ai.model)}</SparkLabel>
        ) : undefined
      }
    >
      {text ? (
        <Markdown
          source={text}
          instanceId={instanceId}
          projectId={projectId}
          projectPath={detail?.row.projectPath ?? ''}
          className='text-[14.5px] leading-6 text-foreground'
        />
      ) : (
        <div className='flex items-center gap-3'>
          <Button
            variant='secondary'
            size='sm'
            disabled={busy || !patch || !!prepared?.tooBig}
            onClick={() => void run()}
          >
            {busy ? copy.summarising : copy.summarise}
          </Button>
          {(error ?? prepared?.tooBig) && (
            <span className='text-xs text-foreground-subtle'>{error ?? prepared?.tooBig}</span>
          )}
        </div>
      )}
    </Card>
  );
}

/** The rules this change trips, each with what matched and the files that tripped it. */
export function FlaggedPanel(props: Ids) {
  const summary = usePatchSummary(props);
  if (!summary || summary.flags.length === 0) return null;
  const bySeverity = (severity: FlagSeverity) =>
    summary.flags.filter((flag) => flag.rule.severity === severity).length;
  return (
    <Card
      title={copy.flagged}
      bodyClassName='px-4'
      action={
        <>
          {(['review', 'block', 'heads-up'] as const)
            .filter((severity) => bySeverity(severity) > 0)
            .map((severity) => (
              <SeverityPill key={severity} severity={severity} count={bySeverity(severity)} />
            ))}
        </>
      }
    >
      {summary.flags.map((flag) => {
        const { color } = SEVERITY[flag.rule.severity];
        const detail =
          flag.rule.kind === 'paths'
            ? copy.matches(flag.rule.patterns.join(', '))
            : copy.overLines(flag.rule.threshold);
        return (
          <div
            key={flag.rule.id}
            className='grid min-h-[42px] grid-cols-[22px_170px_minmax(0,1fr)_auto] items-center gap-3 edge-b last:shadow-none'
          >
            <span style={{ color }} className='grid'>
              <FaRegFlag size={13} />
            </span>
            <span className='truncate font-medium'>{flag.rule.name}</span>
            <span className='truncate font-mono text-xs text-foreground-muted'>{detail}</span>
            <span className='max-w-[260px] truncate font-mono text-xs text-foreground-subtle'>
              {flag.files.map((path) => fileNameOf(path, path)).join(', ')}
            </span>
          </div>
        );
      })}
    </Card>
  );
}

const LINE_ROWS = [
  { key: 'changes', color: '#F2F1EE' },
  { key: 'tests', color: 'var(--positive)' },
  { key: 'dependencies', color: 'var(--info)' },
  { key: 'generated', color: 'var(--merged)' },
  { key: 'binaries', color: 'var(--subtle-foreground)' }
] as const;

/** How many lines are real changes, and how many are tests, lockfiles and generated files. */
export function WhatChangedPanel(props: Ids) {
  const summary = usePatchSummary(props);
  if (!summary) return null;
  const rows = LINE_ROWS.filter((row) => summary.lines[row.key] > 0);
  const total = rows.reduce((sum, row) => sum + summary.lines[row.key], 0);
  if (total === 0) return null;
  const params = {
    instance: String(props.instanceId),
    project: String(props.projectId),
    iid: String(props.iid)
  };
  return (
    <Card
      title={copy.whatChanged}
      action={
        <Button
          variant='ghost'
          size='sm'
          render={<Link to='/mr/$instance/$project/$iid/changes' params={params} />}
        >
          {copy.openChanges}
        </Button>
      }
    >
      <div className='flex h-2 gap-[3px]'>
        {rows.map((row) => (
          <i
            key={row.key}
            style={{
              flex: summary.lines[row.key],
              background: row.key === 'changes' ? row.color : `${row.color}88`
            }}
            className='rounded-[3px]'
          />
        ))}
      </div>
      <div className='mt-3.5 grid grid-cols-4 gap-3'>
        {rows.slice(0, 4).map((row) => (
          <div key={row.key}>
            <div className='flex items-center gap-1.5 text-xs text-foreground-muted'>
              <span style={{ background: row.color }} className='size-1.5 rounded-full' />
              {copy.lineKinds[row.key]}
            </div>
            <div className='mt-1 text-lg font-semibold tabular-nums'>
              {summary.lines[row.key]}
              <span className='text-xs font-normal text-foreground-subtle'> {copy.lines}</span>
            </div>
          </div>
        ))}
      </div>
      <p className='mt-3.5 text-xs text-foreground-muted'>
        {copy.totalNote(total, summary.lines.changes)}
      </p>
    </Card>
  );
}

/** The commits of the merge request, with a link to the full tab. */
export function CommitsPanel({
  instanceId,
  projectId,
  iid,
  branch
}: Ids & { branch: string | undefined }) {
  const { data: commits = [] } = useQuery(mergeRequestCommitsQuery(instanceId, projectId, iid));
  if (commits.length === 0) return null;
  const params = {
    instance: String(instanceId),
    project: String(projectId),
    iid: String(iid)
  };
  return (
    <Card
      title={copy.commits}
      meta={String(commits.length)}
      bodyClassName='px-4 py-1'
      action={
        <span className='font-mono text-xs text-foreground-subtle'>
          <Private kind='branch'>{branch}</Private>
        </span>
      }
    >
      {commits.slice(0, 6).map((commit) => (
        <div key={commit.sha} className='flex min-h-[38px] items-center gap-3'>
          <span className='size-1.5 shrink-0 rounded-full bg-foreground-subtle' />
          <span className='min-w-0 flex-1 truncate'>
            <Private kind='branch'>{commit.title}</Private>
          </span>
          <span className='font-mono text-xs text-foreground-subtle'>{commit.shortSha}</span>
          <span className='w-[50px] text-right text-xs text-foreground-muted'>
            {formatWhen(Math.floor(Date.parse(commit.committedAt) / 1000))}
          </span>
        </div>
      ))}
      {commits.length > 6 && (
        <Link
          to='/mr/$instance/$project/$iid/commits'
          params={params}
          className='block py-2 text-xs text-foreground-muted hover:text-foreground'
        >
          {copy.allCommits(commits.length)}
        </Link>
      )}
    </Card>
  );
}

const STAGE_TONE: Record<string, string> = {
  success: 'var(--positive)',
  failed: 'var(--destructive)',
  running: 'var(--info)',
  pending: 'var(--warning)',
  manual: 'var(--warning)'
};

function seconds(total: number) {
  return total >= 60
    ? `${Math.floor(total / 60)} min ${Math.round(total % 60)} s`
    : `${Math.round(total)} s`;
}

/** The pipeline as a row of stages joined by a line, each coloured by the worst job in it. */
export function PipelinePanel({ instanceId, projectId, iid, headSha }: Ids) {
  const host = useHost(instanceId);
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
  const total = pipeline.jobs.reduce((sum, job) => sum + (job.durationSecs ?? 0), 0);
  return (
    <Card title={hostWords(copy.pipeline, host)} bodyClassName='px-4 pt-[18px] pb-3.5'>
      <div className='flex items-center'>
        {stages.map((stage, index) => {
          const status = worst(stage.jobs);
          const color = STAGE_TONE[status] ?? 'var(--subtle-foreground)';
          const bad = stage.jobs.filter((job) => job === 'failed').length;
          return (
            <div key={stage.name} className='flex flex-1 flex-col items-center gap-2'>
              <div className='flex w-full items-center'>
                <span
                  className={cn('h-0.5 flex-1', index === 0 ? 'bg-transparent' : 'bg-surface-3')}
                />
                <span
                  style={{ background: color }}
                  className='grid size-[22px] place-items-center rounded-full text-black'
                >
                  {status === 'success' ? <FaCheck size={10} /> : <FaExclamation size={10} />}
                </span>
                <span
                  className={cn(
                    'h-0.5 flex-1',
                    index === stages.length - 1 ? 'bg-transparent' : 'bg-surface-3'
                  )}
                />
              </div>
              <span className='text-[13px]'>{stage.name}</span>
              <span className='text-xs text-foreground-muted'>
                {bad > 0 ? copy.failedJobs(bad) : copy.jobs(stage.jobs.length)}
              </span>
            </div>
          );
        })}
      </div>
      <div className='mt-3.5 flex items-center gap-2 pt-3 text-xs text-foreground-muted edge-t'>
        <span className='font-mono'>#{pipeline.id}</span>
        {total > 0 && <span>· {seconds(total)}</span>}
        {headSha && (
          <span>
            · {copy.on} <span className='font-mono'>{headSha.slice(0, 6)}</span>
          </span>
        )}
        <span className='flex-1' />
        <Button
          variant='ghost'
          size='sm'
          className='h-[26px]'
          render={
            <Link
              to='/mr/$instance/$project/$iid/pipeline'
              params={{
                instance: String(instanceId),
                project: String(projectId),
                iid: String(iid)
              }}
            />
          }
        >
          {hostWords(copy.openPipeline, host)}
        </Button>
      </div>
    </Card>
  );
}
