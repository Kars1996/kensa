import { useMemo } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaChevronDown } from 'react-icons/fa';

import { useRegisterPlace } from '@/hooks/use-personal-place';
import { useSetting } from '@/hooks/use-setting';
import { hostOf } from '@/lib/hosts';
import { commands } from '@/lib/ipc';
import { useIssueFixtures } from '@/lib/issues-queries';
import type { Place } from '@/lib/personal-model';
import { usePersonalItems, usePersonalScopes } from '@/lib/personal-queries';
import { instancesQuery, statusQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { branchWorkItemIds } from '@/lib/work-items';

import { PERSONAL_COPY } from '@/constants';

import { TodoAdder } from './todo-adder';
import { TodoSections } from './todo-sections';

/**
 * The place of the branch a local repo has checked out, and the places that relate to it: the
 * request that has it as its source branch, and the issues its name or that request names. The
 * key holds the host and project, so a new clone of the project keeps the notes of its branches.
 */
export function useBranchPlace(repoId: number) {
  const { data: status } = useQuery(statusQuery(repoId));
  const { data: origin } = useQuery({
    queryKey: ['personal', 'origin', repoId],
    queryFn: () => commands.personalRepoOrigin(repoId),
    staleTime: 5 * 60_000
  });
  const { data: instances = [] } = useQuery(instancesQuery);
  const fixtures = useIssueFixtures();
  const branch = status?.branch ?? null;
  const place = useMemo<Place | null>(
    () =>
      branch
        ? {
            kind: 'branch',
            // A repo with no recognised remote keeps its notes under its own folder.
            instanceId: origin?.instanceId ?? 0,
            projectPath: origin?.projectPath ?? `local/${repoId}`,
            branch
          }
        : null,
    [branch, origin, repoId]
  );
  const canName =
    fixtures ||
    (origin ? hostOf(instances.find((item) => item.id === origin.instanceId)).issues : false);
  const ids = useMemo(() => (canName ? branchWorkItemIds(branch) : []), [canName, branch]);
  const refs = usePersonalScopes(place, { branchIds: ids });
  const label = branch ?? '';
  const context = useMemo(() => ({ refs, label, repoId }), [refs, label, repoId]);
  return { place, refs, label, branch, context };
}

/** The count of open todos for the branch, as a small number on the branch button of the toolbar. */
export function BranchTodoBadge({ repoId }: { repoId: number }) {
  const [onBranches] = useSetting('personalOnBranches');
  const [badge] = useSetting('personalBadge');
  if (!onBranches) return null;
  return <BranchTodoBadgeInner repoId={repoId} showCount={badge} />;
}

function BranchTodoBadgeInner({ repoId, showCount }: { repoId: number; showCount: boolean }) {
  const { place, refs, label } = useBranchPlace(repoId);
  // The toolbar is always on screen in a repo, so the place is known to the T key from here.
  useRegisterPlace(place ? { place, refs, label, repoId } : null);
  const { data: items = [] } = usePersonalItems(refs, showCount);
  const open = items.filter((item) => item.kind === 'todo' && !item.done).length;
  if (!showCount || open === 0) return null;
  return (
    <span
      data-tip={PERSONAL_COPY.card.openCount(open)}
      className='grid h-4 min-w-4 place-items-center rounded-full bg-surface-3 px-1 text-[10px] leading-none font-medium text-foreground-muted tabular-nums'
    >
      {open}
    </span>
  );
}

/**
 * A strip above the commit box: the open todos of the branch and of what relates to it, with a
 * line to add one. It folds to a single line, and remembers that.
 */
export function BranchTodos({ repoId }: { repoId: number }) {
  const [onBranches] = useSetting('personalOnBranches');
  if (!onBranches) return null;
  return <BranchTodosInner repoId={repoId} />;
}

function BranchTodosInner({ repoId }: { repoId: number }) {
  const [open, setOpen] = useSetting('personalStripOpen');
  const { place, refs, context } = useBranchPlace(repoId);
  const { data: items = [] } = usePersonalItems(refs, place !== null);
  const count = items.filter((item) => item.kind === 'todo' && !item.done).length;
  if (!place) return null;
  return (
    <section aria-label={PERSONAL_COPY.strip.title} className='shrink-0 px-2.5 pb-1.5 edge-t'>
      <button
        type='button'
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-tip={open ? PERSONAL_COPY.strip.collapse : PERSONAL_COPY.strip.expand}
        className='flex h-8 w-full items-center gap-2 rounded-md px-1 text-left text-xs font-medium text-foreground-muted outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60'
      >
        <FaChevronDown
          size={9}
          className={cn('shrink-0 transition-transform duration-150', !open && '-rotate-90')}
        />
        <span className='min-w-0 flex-1 truncate'>{PERSONAL_COPY.strip.title}</span>
        {count > 0 && (
          <span className='grid h-4 min-w-4 place-items-center rounded-full bg-surface-3 px-1 text-[10px] tabular-nums'>
            {count}
          </span>
        )}
      </button>
      {open && (
        <div className='flex max-h-52 flex-col gap-1.5 overflow-y-auto pb-1'>
          <TodoAdder context={context} placeholder={PERSONAL_COPY.strip.add} />
          <TodoSections items={items} refs={refs} filter='open' flat />
          {count === 0 && (
            <p className='px-1 text-xs text-foreground-subtle'>{PERSONAL_COPY.strip.empty}</p>
          )}
        </div>
      )}
    </section>
  );
}
