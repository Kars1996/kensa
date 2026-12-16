import { useMemo } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaRegFlag } from 'react-icons/fa';

import { Private } from '@/components/global/private';
import { Button } from '@/components/ui/button';
import { openCreatePr } from '@/hooks/use-create-pr';
import { useSetting } from '@/hooks/use-setting';
import { summarizePatch, evaluateFlags } from '@/lib/flags';
import type { BranchStat } from '@/lib/ipc';
import { branchDiffQuery, statusQuery, unpushedQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { LocalReviewCard } from './local-review-card';

const copy = COPY.localRepo.preview;

type Props = { repoId: number; branch: BranchStat | undefined; detached: boolean };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className='border-t border-line-subtle px-3.5 py-3'>
      <h3 className='mb-2 text-xs font-medium tracking-wide text-foreground-subtle uppercase'>
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * What would happen if the current branch went to the host now: which commits a push sends, and
 * how the request would look, with its changes against the base and the flags they trip.
 * Everything here comes from the local clone, so it works before anything is pushed.
 */
export function PreviewPanel({ repoId, branch, detached }: Props) {
  const { data: status } = useQuery(statusQuery(repoId));
  const { data: unpushed } = useQuery(unpushedQuery(repoId));
  const base = branch?.base ?? '';
  const { data: diff } = useQuery({
    ...branchDiffQuery(repoId, branch?.fullRef ?? '', base, branch?.tip ?? ''),
    enabled: Boolean(branch?.base)
  });
  const [flagRules] = useSetting('flagRules');
  const [categories] = useSetting('fileCategories');
  const flags = useMemo(
    () => (diff ? evaluateFlags(flagRules, categories, summarizePatch(diff.patch)) : []),
    [diff, flagRules, categories]
  );

  if (!branch) {
    return (
      <p className='p-4 text-[13px] text-foreground-subtle'>
        {detached ? COPY.localRepo.branches.detached : copy.noBranch}
      </p>
    );
  }
  const dirty = status ? status.staged.length + status.unstaged.length : 0;
  const unpublished = status !== undefined && status.upstream === null;
  const toPush = unpushed?.commits ?? [];
  return (
    <div className='min-h-0 flex-1 overflow-y-auto'>
      <header className='px-3.5 pt-2 pb-3'>
        <h2 className='text-[15px] font-semibold tracking-tight'>
          <Private kind='branch'>{branch.name}</Private>
        </h2>
        <p className='mt-0.5 text-xs text-foreground-subtle'>
          {branch.base ? copy.against(branch.base) : copy.noBase}
        </p>
      </header>
      <Section title={copy.pushTitle}>
        {status === undefined ? null : unpublished ? (
          <p className='text-[13px]'>{copy.notPublished(toPush.length)}</p>
        ) : toPush.length === 0 ? (
          <p className='text-[13px] text-foreground-muted'>{copy.nothingToPush}</p>
        ) : (
          <p className='text-[13px]'>{copy.willPush(toPush.length, status.upstream ?? '')}</p>
        )}
        {toPush.length > 0 && (
          <ul className='mt-2 space-y-1'>
            {toPush.map((commit) => (
              <li key={commit.sha} className='flex gap-2 text-[13px]'>
                <span className='shrink-0 font-mono text-xs text-foreground-subtle'>
                  {commit.shortSha}
                </span>
                <span className='min-w-0 truncate'>{commit.summary}</span>
              </li>
            ))}
          </ul>
        )}
        {dirty > 0 && <p className='mt-2 text-xs text-warning'>{copy.uncommitted(dirty)}</p>}
      </Section>
      <Section title={copy.requestTitle}>
        {branch.base ? (
          <>
            <p className='text-[13px]'>{copy.summary(branch.ahead, branch.files)}</p>
            <p className='mt-1 font-mono text-xs'>
              <span className='text-positive'>+{branch.added}</span>{' '}
              <span className='text-negative'>−{branch.removed}</span>
            </p>
            {branch.behind > 0 && (
              <p className='mt-2 text-xs text-warning'>{copy.behind(branch.behind, branch.base)}</p>
            )}
          </>
        ) : (
          <p className='text-[13px] text-foreground-muted'>{copy.noBase}</p>
        )}
      </Section>
      <Section title={copy.flagsTitle}>
        {flags.length === 0 ? (
          <p className='text-[13px] text-foreground-muted'>{copy.noFlags}</p>
        ) : (
          <ul className='space-y-1.5'>
            {flags.map((flag) => (
              <li key={flag.rule.id} className='flex items-center gap-2 text-[13px]'>
                <FaRegFlag size={10} className='shrink-0 text-flag' />
                <span className='min-w-0 flex-1 truncate'>{flag.rule.name}</span>
                {flag.files.length > 0 && (
                  <span className='text-xs text-foreground-subtle'>
                    {copy.fileCount(flag.files.length)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {branch.base && (
        <LocalReviewCard
          repoId={repoId}
          branch={branch.name}
          base={branch.base}
          tip={branch.tip}
          patch={diff?.patch}
        />
      )}
      <div className='border-t border-line-subtle px-3.5 py-3'>
        <Button
          size='sm'
          disabled={!branch.base}
          onClick={() => openCreatePr({ repoId, source: branch.name })}
        >
          {copy.open}
        </Button>
      </div>
    </div>
  );
}
