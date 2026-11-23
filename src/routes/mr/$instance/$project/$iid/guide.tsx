import { useMemo, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { FaArrowRight, FaCheck, FaRegFileAlt } from 'react-icons/fa';

import { PatchView } from '@/components/diff/lazy-patch-view';
import { fileStats, filterPatch, splitPath, usePatchFiles } from '@/components/diff/patch-stats';
import { Checkbox } from '@/components/global/checkbox';
import { SparkLabel } from '@/components/global/spark-label';
import { Button } from '@/components/ui/button';
import { useSetting } from '@/hooks/use-setting';
import { extractJson, useAi } from '@/lib/ai';
import { describeError } from '@/lib/ipc';
import { mergeRequestFileLoader } from '@/lib/mr-file-loader';
import {
  mergeRequestCommitsQuery,
  mergeRequestPatchQuery,
  mergeRequestQuery,
  rangePatchQuery
} from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

export const Route = createFileRoute('/mr/$instance/$project/$iid/guide')({ component: GuidePage });

const copy = COPY.mr.guide;

type Step = {
  id: string;
  title: string;
  summary: string;
  caveat: string | null;
  /** Files of the whole merge request that belong to this step. A step without them is one commit. */
  files: string[] | null;
  sha?: string;
  parentSha?: string;
};

type Draft = {
  steps: Array<{ title: string; summary: string; caveat?: string | null; files: string[] }>;
};

/** The drafted steps of a merge request, saved against its head commit. */
export const guideKey = (mrKey: string, headSha: string) => `guide:${mrKey}:${headSha}`;

const SYSTEM = `You help a code reviewer read a merge request in a sensible order.
Reply with only a JSON object, no other text:
{"steps":[{"title":string,"summary":string,"caveat":string|null,"files":[string]}]}
Rules: 3 to 6 steps. Order them so each step builds on the one before. Every changed file appears in exactly one step, written exactly as given. A title is short and says what the step does. A summary is one to three plain sentences on what changed and why. A caveat is one sentence on a risk or a behaviour change the reviewer should check, or null. Do not praise, do not tell the reviewer to approve, and do not invent files.`;

function GuidePage() {
  const params = Route.useParams();
  const instanceId = Number(params.instance);
  const projectId = Number(params.project);
  const iid = Number(params.iid);
  const mrKey = `${instanceId}:${projectId}:${iid}`;
  const ai = useAi();
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const { data: commits = [] } = useQuery(mergeRequestCommitsQuery(instanceId, projectId, iid));
  const headSha = detail?.headSha ?? '';
  const { data: wholePatch } = useQuery({
    ...mergeRequestPatchQuery(instanceId, projectId, iid, headSha),
    enabled: headSha !== ''
  });
  const allFiles = usePatchFiles(wholePatch);
  const [reviewedAll, setReviewedAll] = useSetting('guideReviewed');
  const [selected, setSelected] = useState(0);
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saved = ai.cached(guideKey(mrKey, headSha));
  const drafted = useMemo<Step[] | null>(() => {
    if (!saved) return null;
    try {
      const data = JSON.parse(saved) as Draft;
      return data.steps.map((step, index) => ({
        id: String(index),
        title: step.title,
        summary: step.summary,
        caveat: step.caveat ?? null,
        files: step.files
      }));
    } catch {
      return null;
    }
  }, [saved]);
  // With no draft, a step is a commit, in the order they were made.
  const steps: Step[] =
    drafted ??
    commits.map((commit) => ({
      id: commit.sha,
      title: commit.title,
      summary: '',
      caveat: null,
      files: null,
      sha: commit.sha,
      parentSha: commit.parentSha
    }));
  const step = steps[Math.min(selected, Math.max(0, steps.length - 1))];
  const reviewed = new Set(reviewedAll[mrKey] ?? []);
  const toggleReviewed = (id: string) => {
    const next = new Set(reviewed);
    if (!next.delete(id)) next.add(id);
    setReviewedAll({ ...reviewedAll, [mrKey]: [...next] });
  };

  // What the step shows: its files out of the whole patch, or the patch of its commit.
  const { data: commitPatch } = useQuery({
    ...rangePatchQuery(instanceId, projectId, '', step?.sha ?? ''),
    enabled: Boolean(step?.sha) && step?.files === null
  });
  const stepPatch =
    step?.files && wholePatch
      ? filterPatch(wholePatch, (path) => step.files?.includes(path) ?? false)
      : commitPatch;
  const stepFiles = usePatchFiles(stepPatch);
  const loaderBase = step?.sha ? (step.parentSha ?? '') : (detail?.baseSha ?? '');
  const loaderHead = step?.sha ?? headSha;
  const loader = useMemo(
    () =>
      loaderHead
        ? mergeRequestFileLoader(instanceId, projectId, loaderBase, loaderHead)
        : undefined,
    [instanceId, projectId, loaderBase, loaderHead]
  );

  const draft = async () => {
    setDrafting(true);
    setError(null);
    try {
      const listing = allFiles
        .map((file) => {
          const stats = fileStats(file);
          return `${file.name} (+${stats.added} -${stats.removed})`;
        })
        .join('\n');
      const prompt = [
        `Title: ${detail?.row.title ?? ''}`,
        `Description:\n${detail?.description || '(none)'}`,
        `Commits, oldest first:\n${commits.map((commit) => `${commit.shortSha} ${commit.title}`).join('\n')}`,
        `Changed files:\n${listing}`,
        `Diff:\n${wholePatch ?? ''}`
      ].join('\n\n');
      const answer = await ai.complete(SYSTEM, prompt);
      const parsed = extractJson<Draft>(answer);
      if (!parsed || !Array.isArray(parsed.steps) || parsed.steps.length === 0) {
        throw new Error(copy.unreadable);
      }
      // Files the model left out go in a last step, so nothing is missed in the review.
      const named = new Set(parsed.steps.flatMap((item) => item.files));
      const rest = allFiles.map((file) => file.name).filter((name) => !named.has(name));
      const steps = rest.length
        ? [...parsed.steps, { title: copy.restTitle, summary: copy.restSummary, files: rest }]
        : parsed.steps;
      ai.remember(guideKey(mrKey, headSha), JSON.stringify({ steps }));
      setSelected(0);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : describeError(failure));
    } finally {
      setDrafting(false);
    }
  };

  if (!detail) return <p className='p-6 text-[13px] text-foreground-subtle'>{COPY.mr.loading}</p>;
  if (steps.length === 0) {
    return <p className='p-6 text-[13px] text-foreground-subtle'>{copy.none}</p>;
  }
  const index = steps.indexOf(step);
  const next = steps[index + 1];
  return (
    <div className='flex min-h-0 flex-1'>
      <aside className='flex w-[300px] shrink-0 flex-col gap-3 overflow-y-auto p-4 shadow-[inset_-1px_0_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
        <p className='text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
          {copy.allSteps}
        </p>
        <ol className='flex flex-col gap-0.5'>
          {steps.map((item, position) => (
            <li key={item.id}>
              <button
                type='button'
                onClick={() => setSelected(position)}
                className={cn(
                  'flex w-full items-start gap-3 rounded-[10px] px-2.5 py-2 text-left transition-colors hover:bg-white/4',
                  position === index && 'bg-secondary'
                )}
              >
                <span className='mt-px font-mono text-xs text-foreground-subtle tabular-nums'>
                  {String(position + 1).padStart(2, '0')}
                </span>
                <span className='min-w-0 flex-1 text-[13.5px] leading-5'>{item.title}</span>
                {reviewed.has(item.id) && <FaCheck size={11} className='mt-1 text-positive' />}
              </button>
            </li>
          ))}
        </ol>
        <div className='mt-1 flex flex-col gap-2 border-t border-white/6 pt-3'>
          {drafted ? (
            <SparkLabel onDismiss={() => ai.forget(guideKey(mrKey, headSha))}>
              {copy.draftedBy(ai.model)}
            </SparkLabel>
          ) : (
            <p className='text-xs text-foreground-subtle'>{copy.fromCommits}</p>
          )}
          {ai.on('guide') && (
            <Button
              variant='secondary'
              size='sm'
              disabled={drafting || !wholePatch}
              onClick={() => void draft()}
            >
              {drafting ? copy.drafting : drafted ? copy.redraft : copy.draft}
            </Button>
          )}
          {!ai.on('guide') && (
            <p className='text-xs leading-4 text-foreground-subtle'>{copy.aiHint}</p>
          )}
          {error && <p className='text-xs leading-4 text-negative'>{error}</p>}
        </div>
      </aside>
      <section id='diff-scroll' className='min-w-0 flex-1 overflow-y-auto'>
        {step && (
          <div className='mx-auto flex max-w-[960px] flex-col gap-5 px-6 py-5'>
            <header className='flex items-start gap-4'>
              <div className='min-w-0 flex-1'>
                <h2 className='text-[19px] leading-7 font-semibold tracking-tight'>{step.title}</h2>
                <p className='mt-0.5 font-mono text-xs text-foreground-subtle'>
                  {String(index + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}
                </p>
              </div>
              <Checkbox
                checked={reviewed.has(step.id)}
                onChange={() => toggleReviewed(step.id)}
                label={copy.reviewed}
                className='mt-1.5'
              />
            </header>
            {step.summary && (
              <p className='text-[14.5px] leading-6 text-[#D9D7D1]'>{step.summary}</p>
            )}
            {step.caveat && (
              <p className='rounded-[10px] bg-warning/8 px-3.5 py-2.5 text-[13.5px] leading-5 text-[#E8C48F]'>
                {step.caveat}
              </p>
            )}
            <ul className='flex flex-wrap gap-2'>
              {stepFiles.map((file) => {
                const stats = fileStats(file);
                const { dir, name } = splitPath(file.name);
                return (
                  <li
                    key={file.name}
                    className='inline-flex h-8 items-center gap-2 rounded-lg bg-white/4 px-2.5 text-[13px] ring-1 ring-white/7'
                  >
                    <FaRegFileAlt size={11} className='text-foreground-subtle' />
                    <span className='font-medium'>{name}</span>
                    <span className='text-xs text-foreground-subtle'>{dir}</span>
                    <span className='font-mono text-xs'>
                      <span className='text-positive'>+{stats.added}</span>
                      {stats.removed > 0 && (
                        <span className='ml-1 text-negative'>−{stats.removed}</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className='overflow-hidden rounded-[14px] ring-1 ring-white/8'>
              {stepPatch ? (
                <PatchView
                  key={step.id}
                  patch={stepPatch}
                  group={`guide-${step.id}`}
                  diffStyle='unified'
                  loadFiles={loader}
                />
              ) : (
                <p className='p-6 text-[13px] text-foreground-subtle'>{COPY.mr.loading}</p>
              )}
            </div>
            <footer className='flex items-center gap-3 pb-6'>
              <span className='flex-1' />
              {next ? (
                <Button
                  onClick={() => {
                    if (!reviewed.has(step.id)) toggleReviewed(step.id);
                    setSelected(index + 1);
                  }}
                >
                  {copy.next(next.title)}
                  <FaArrowRight size={11} />
                </Button>
              ) : (
                <Button disabled={reviewed.has(step.id)} onClick={() => toggleReviewed(step.id)}>
                  {copy.finish}
                </Button>
              )}
            </footer>
          </div>
        )}
      </section>
    </div>
  );
}
