import { useState } from 'react';

import { FaChevronDown, FaChevronLeft, FaChevronRight } from 'react-icons/fa';

import { Private } from '@/components/global/private';
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SelectField } from '@/components/ui/select';
import { formatWhen } from '@/lib/format';
import type { MrCommit, MrVersion } from '@/lib/ipc';
import { toUnixSeconds } from '@/lib/people';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

/** Which part of the merge request the diff shows. */
export type Scope =
  | { kind: 'all' }
  | { kind: 'commit'; sha: string }
  | { kind: 'range'; from: string; to: string; label: string };

const copy = COPY.mr.scope;

type Props = {
  scope: Scope;
  commits: MrCommit[];
  versions: MrVersion[];
  /** When the user last commented, as Unix milliseconds. `null` if they never did. */
  reviewedAt: number | null;
  /** The commits made after that. */
  newCommits: Set<string>;
  /** The push the user last saw, when there is a newer one. */
  sinceReview: MrVersion | null;
  onChange: (scope: Scope) => void;
};

const when = (iso: string) => formatWhen(toUnixSeconds(iso));

function Badge({ children }: { children: string }) {
  return (
    <span className='shrink-0 rounded bg-warning/15 px-1.5 py-px text-[10.5px] text-warning'>
      {children}
    </span>
  );
}

/** The two pushes to compare. Both are picked from the list of versions. */
function CompareVersions({
  versions,
  onApply
}: {
  versions: MrVersion[];
  onApply: (from: MrVersion, to: MrVersion) => void;
}) {
  // Oldest first reads as a timeline.
  const ordered = [...versions].reverse();
  const [from, setFrom] = useState(ordered.length > 1 ? ordered.length - 2 : 0);
  const [to, setTo] = useState(ordered.length - 1);
  const label = (version: MrVersion, index: number) =>
    `${copy.version} ${index + 1} · ${when(version.createdAt)}`;
  if (ordered.length < 2) {
    return <p className='px-3 py-2 text-xs text-foreground-subtle'>{copy.oneVersion}</p>;
  }
  return (
    <div className='flex flex-col gap-2 p-3'>
      <label className='flex items-center gap-2 text-xs text-foreground-subtle'>
        <span className='w-9'>{copy.from}</span>
        <SelectField
          aria-label={copy.from}
          className='h-7 flex-1 text-xs'
          value={from}
          onValueChange={setFrom}
          options={ordered.map((version, index) => ({
            value: index,
            label: label(version, index)
          }))}
        />
      </label>
      <label className='flex items-center gap-2 text-xs text-foreground-subtle'>
        <span className='w-9'>{copy.to}</span>
        <SelectField
          aria-label={copy.to}
          className='h-7 flex-1 text-xs'
          value={to}
          onValueChange={setTo}
          options={ordered.map((version, index) => ({
            value: index,
            label: label(version, index)
          }))}
        />
      </label>
      <button
        type='button'
        disabled={from === to}
        onClick={() => onApply(ordered[from], ordered[to])}
        className='h-7 rounded-md bg-secondary text-xs font-medium transition-colors hover:bg-[#2d2d2b] disabled:opacity-40'
      >
        {copy.compare}
      </button>
    </div>
  );
}

/** The bar above the diff: pick the commit or the versions to look at, step through commits. */
export function ScopeBar({
  scope,
  commits,
  versions,
  reviewedAt,
  newCommits,
  sinceReview,
  onChange
}: Props) {
  const [open, setOpen] = useState(false);
  const pick = (next: Scope) => {
    onChange(next);
    setOpen(false);
  };
  const index =
    scope.kind === 'commit' ? commits.findIndex((commit) => commit.sha === scope.sha) : -1;
  const step = (by: -1 | 1) => {
    // From the whole diff, "next" goes to the first commit and "previous" to the last.
    const target = index === -1 ? (by === 1 ? 0 : commits.length - 1) : index + by;
    const commit = commits[target];
    if (commit) onChange({ kind: 'commit', sha: commit.sha });
  };
  const current = commits[index];
  const title =
    scope.kind === 'all'
      ? copy.all
      : scope.kind === 'range'
        ? scope.label
        : current
          ? `${copy.commit} ${index + 1} ${copy.of} ${commits.length} · ${current.title}`
          : copy.commit;
  const arrow =
    'grid size-7 place-items-center rounded-md text-foreground-muted transition-colors hover:bg-white/6 hover:text-foreground disabled:pointer-events-none disabled:opacity-35';

  return (
    <div className='flex h-11 shrink-0 items-center gap-2 px-3 shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger className='inline-flex h-8 max-w-[420px] items-center gap-2 rounded-[10px] bg-[#1A1A19] pr-2.5 pl-3 text-[13px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_7%,transparent)] outline-none hover:text-foreground'>
          <span className='truncate'>{title}</span>
          <FaChevronDown size={9} className='shrink-0 text-foreground-subtle' />
        </PopoverTrigger>
        <PopoverContent align='start' className='w-[420px] p-0'>
          <Command>
            <CommandInput placeholder={copy.search} />
            <CommandList className='max-h-[320px]'>
              <CommandGroup>
                <CommandItem
                  value='all changes'
                  data-checked={scope.kind === 'all'}
                  onSelect={() => pick({ kind: 'all' })}
                >
                  <span className='flex-1'>{copy.all}</span>
                </CommandItem>
                {sinceReview && (
                  <CommandItem
                    value='since your review'
                    data-checked={scope.kind === 'range' && scope.label === copy.sinceReview}
                    onSelect={() =>
                      pick({
                        kind: 'range',
                        from: sinceReview.headSha,
                        to: versions[0].headSha,
                        label: copy.sinceReview
                      })
                    }
                  >
                    <span className='flex-1'>{copy.sinceReview}</span>
                    <Badge>{copy.changed}</Badge>
                  </CommandItem>
                )}
              </CommandGroup>
              <CommandGroup heading={copy.commits}>
                {commits.map((commit, position) => (
                  <CommandItem
                    key={commit.sha}
                    value={`${position + 1} ${commit.title} ${commit.shortSha}`}
                    data-checked={scope.kind === 'commit' && scope.sha === commit.sha}
                    onSelect={() => pick({ kind: 'commit', sha: commit.sha })}
                    className='gap-2'
                  >
                    <span className='w-4 shrink-0 text-right text-xs text-foreground-subtle tabular-nums'>
                      {position + 1}
                    </span>
                    <span className='min-w-0 flex-1 truncate'>
                      <Private kind='branch'>{commit.title}</Private>
                    </span>
                    {newCommits.has(commit.sha) && <Badge>{copy.newBadge}</Badge>}
                    <span className='shrink-0 font-mono text-[11px] text-foreground-subtle'>
                      {commit.shortSha}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
          <div className='shadow-[inset_0_1px_0_color-mix(in_srgb,var(--color-white)_7%,transparent)]'>
            <p className='px-3 pt-2.5 text-xs font-medium text-foreground-subtle'>
              {copy.compareVersions}
            </p>
            <CompareVersions
              versions={versions}
              onApply={(from, to) =>
                pick({
                  kind: 'range',
                  from: from.headSha,
                  to: to.headSha,
                  label: `${copy.version} ${versions.length - versions.indexOf(from)} → ${versions.length - versions.indexOf(to)}`
                })
              }
            />
          </div>
        </PopoverContent>
      </Popover>
      {commits.length > 1 && (
        <div className='flex items-center'>
          <button
            type='button'
            aria-label={copy.previous}
            data-tip={copy.previous}
            disabled={index === 0}
            onClick={() => step(-1)}
            className={arrow}
          >
            <FaChevronLeft size={10} />
          </button>
          <button
            type='button'
            aria-label={copy.next}
            data-tip={copy.next}
            disabled={index === commits.length - 1}
            onClick={() => step(1)}
            className={arrow}
          >
            <FaChevronRight size={10} />
          </button>
        </div>
      )}
      {scope.kind !== 'all' && (
        <button
          type='button'
          onClick={() => onChange({ kind: 'all' })}
          className='h-7 rounded-md px-2 text-xs text-foreground-muted transition-colors hover:bg-white/6 hover:text-foreground'
        >
          {copy.showAll}
        </button>
      )}
      <span className='flex-1' />
      {sinceReview && reviewedAt !== null && (
        <button
          type='button'
          data-tip={copy.sinceReviewHint}
          onClick={() =>
            onChange({
              kind: 'range',
              from: sinceReview.headSha,
              to: versions[0].headSha,
              label: copy.sinceReview
            })
          }
          className={cn(
            'inline-flex h-7 items-center gap-2 rounded-lg bg-warning/12 px-2.5 text-xs text-warning transition-colors hover:bg-warning/18'
          )}
        >
          <span className='size-1.5 rounded-full bg-warning' />
          {copy.changed}
          {newCommits.size > 0 && ` · ${copy.newCommits(newCommits.size)}`}
        </button>
      )}
      {scope.kind !== 'all' && (
        <span className='text-xs text-foreground-subtle'>{copy.commentsOff}</span>
      )}
    </div>
  );
}
