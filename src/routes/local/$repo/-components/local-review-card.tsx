import { useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import { FindingBody } from '@/components/global/ai-finding';
import { SparkLabel } from '@/components/global/spark-label';
import { Button } from '@/components/ui/button';
import { useAi } from '@/lib/ai';
import { prepareDiff } from '@/lib/ai-input';
import { loadReview, reviewKey, reviewPatch } from '@/lib/ai-review';
import { commands, describeError } from '@/lib/ipc';

import { COPY } from '@/constants';

const copy = COPY.mr.review;

type Props = {
  repoId: number;
  branch: string;
  base: string;
  /** The commit the branch ends at. A saved review is only current for this commit. */
  tip: string;
  patch: string | undefined;
};

/**
 * The AI review of a branch that may not be pushed yet. It is the review of a merge request, run
 * on the changes against the base. Nothing leaves the machine except what the model gets.
 */
export function LocalReviewCard({ repoId, branch, base, tip, patch }: Props) {
  const ai = useAi();
  const queryClient = useQueryClient();
  const cacheKey = reviewKey(`local:${repoId}:${branch}`);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  if (!ai.on('review')) return null;
  // Reading the cache through `ai` makes this render again when a review is saved.
  void ai.cached(cacheKey);
  const saved = loadReview(queryClient, `local:${repoId}:${branch}`);
  const current = saved && saved.sha === tip ? saved : null;
  const tooBig = patch ? prepareDiff(queryClient, patch).tooBig : null;
  const run = async () => {
    if (patch === undefined) return;
    setError(null);
    setStatus(copy.reading);
    setDismissed(new Set());
    try {
      await reviewPatch({
        queryClient,
        cacheKey,
        sha: tip,
        title: branch,
        description: COPY.localRepo.preview.reviewIntro(branch, base),
        patch,
        readFile: (path) => commands.readFileVersion(repoId, tip, path).catch(() => null),
        subject: 'branch',
        onStatus: setStatus
      });
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setStatus(null);
    }
  };
  const shown = current?.findings.filter((finding) => !dismissed.has(finding.id)) ?? [];
  return (
    <section className='border-t border-line-subtle px-3.5 py-3'>
      <div className='mb-2 flex items-center gap-2'>
        <h3 className='text-xs font-medium tracking-wide text-foreground-subtle uppercase'>
          {copy.title}
        </h3>
        <span className='flex-1' />
        {current && <SparkLabel>{copy.writtenBy(ai.model)}</SparkLabel>}
      </div>
      {!current ? (
        <div className='flex flex-col gap-2'>
          <p className='text-[13px] leading-5 text-foreground-muted'>{copy.intro}</p>
          <div className='flex flex-wrap items-center gap-3'>
            <Button
              variant='secondary'
              size='sm'
              disabled={status !== null || patch === undefined || !!tooBig}
              onClick={() => void run()}
            >
              {status ?? COPY.localRepo.preview.reviewRun}
            </Button>
            {(error ?? tooBig) && (
              <span className='text-xs text-foreground-subtle'>{error ?? tooBig}</span>
            )}
          </div>
        </div>
      ) : (
        <>
          <p className='mb-1 text-xs text-foreground-subtle'>{copy.count(shown.length)}</p>
          {shown.length === 0 ? (
            <p className='text-[13px] text-foreground-muted'>{copy.nothing}</p>
          ) : (
            <ul className='divide-y divide-white/6'>
              {shown.map((finding) => (
                <li key={finding.id} className='flex flex-col gap-2 py-3'>
                  <FindingBody finding={finding} />
                  <div>
                    <Button
                      variant='ghost'
                      size='sm'
                      onClick={() => setDismissed((old) => new Set(old).add(finding.id))}
                    >
                      {copy.dismiss}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className='mt-2 flex items-center gap-3 text-xs text-foreground-subtle'>
            <span className='flex-1'>
              {current.looked.length > 0 ? copy.looked(current.looked.length) : copy.diffOnly}
              {' · '}
              {copy.caution}
            </span>
            <Button variant='ghost' size='sm' disabled={status !== null} onClick={() => void run()}>
              {status ?? copy.again}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
