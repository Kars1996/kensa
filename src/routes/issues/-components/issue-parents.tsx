import { createContext, useContext } from 'react';

import { FaChevronRight } from 'react-icons/fa';

import type { Issue } from '@/lib/bindings.gen';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { KindIcon } from './issue-icons';

/**
 * The parents of an issue from the top down, among the issues the screen knows. The page provides
 * it, so a row or a card shows its breadcrumb without every list passing the parents along.
 */
export const ParentsContext = createContext<(issue: Issue) => Issue[]>(() => []);

/** The known parents of an issue, from the top down. */
export const useParents = (issue: Issue) => useContext(ParentsContext)(issue);

/** What a breadcrumb says in a tooltip: every parent with its type, then a chevron. */
export const crumbText = (chain: Issue[]) =>
  chain.map((parent) => `${parent.kind} ${parent.key} ${parent.title}`).join(' › ');

/**
 * The parent of an issue as a small chip: the glyph of its type and its title, with the whole chain
 * in the tooltip. `known` is false while the parent is named by the issue but not loaded.
 */
export function ParentChip({
  issue,
  chain,
  className
}: {
  issue: Issue;
  chain: Issue[];
  className?: string;
}) {
  if (issue.parentId === null) return null;
  const nearest = chain[chain.length - 1];
  return (
    <span
      data-tip={nearest ? crumbText(chain) : `#${issue.parentId}`}
      className={cn(
        'inline-flex h-5 max-w-44 min-w-0 shrink items-center gap-1 rounded-md bg-white/[0.04] px-1.5 text-[11.5px] text-foreground-subtle',
        className
      )}
    >
      {nearest ? (
        <>
          <KindIcon kind={nearest.kind} size={10} />
          <span className='truncate'>{nearest.title}</span>
        </>
      ) : (
        <span className='font-mono'>#{issue.parentId}</span>
      )}
    </span>
  );
}

/** "Epic › Feature ›" as a line of links: used above the title of an issue. */
export function Breadcrumb({
  chain,
  onOpen,
  className
}: {
  chain: Issue[];
  onOpen: (issue: Issue) => void;
  className?: string;
}) {
  if (chain.length === 0) return null;
  return (
    <nav
      aria-label={COPY.issues.tree.parents}
      className={cn('flex min-w-0 items-center gap-1.5', className)}
    >
      {chain.map((parent) => (
        <span
          key={`${parent.instanceId}:${parent.id}`}
          className='flex min-w-0 items-center gap-1.5'
        >
          <button
            type='button'
            onClick={() => onOpen(parent)}
            data-tip={`${parent.key} ${parent.title}`}
            className='inline-flex min-w-0 items-center gap-1.5 rounded-md text-[13px] text-foreground-subtle transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60'
          >
            <KindIcon kind={parent.kind} size={11} />
            <span className='truncate'>{parent.title}</span>
          </button>
          <FaChevronRight size={8} aria-hidden className='shrink-0 text-foreground-subtle' />
        </span>
      ))}
    </nav>
  );
}
