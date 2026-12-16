import { useState } from 'react';

import { useNavigate } from '@tanstack/react-router';
import { FaPlus, FaTimes } from 'react-icons/fa';

import { IssueMention } from '@/components/global/issue-mention';
import type { Issue } from '@/lib/bindings.gen';
import { mentionedWorkItems } from '@/lib/issues-model';
import { useCommitIssues, useCommitLinks } from '@/lib/issues-queries/commits';
import { StatusIcon } from '@/routes/issues/-components/issue-icons';

import { COPY } from '@/constants';

import { useRepoWorkItems } from '../-lib/use-repo-work-items';
import { LinkWorkItemDialog } from './link-work-item-dialog';

const copy = COPY.localRepo.history.workItems;

function LinkedChip({ issue, onUnlink }: { issue: Issue; onUnlink: () => void }) {
  const navigate = useNavigate();
  return (
    <span className='inline-flex h-6 max-w-full items-center gap-1.5 rounded-md bg-secondary pr-1 pl-2 text-xs'>
      <StatusIcon category={issue.category} size={11} />
      <button
        type='button'
        aria-label={COPY.issues.mention.open(issue.id)}
        onClick={() =>
          void navigate({
            to: '/issues/$instance/$id',
            params: { instance: String(issue.instanceId), id: String(issue.id) }
          })
        }
        className='inline-flex min-w-0 items-center gap-1.5 hover:text-foreground'
      >
        <span className='font-mono text-foreground-muted'>{issue.key}</span>
        <span className='max-w-[200px] truncate'>{issue.title}</span>
      </button>
      <button
        type='button'
        aria-label={copy.unlink(issue.key)}
        data-tip={copy.unlink(issue.key)}
        onClick={onUnlink}
        className='grid size-4 place-items-center rounded text-foreground-subtle hover:text-foreground'
      >
        <FaTimes size={9} />
      </button>
    </span>
  );
}

/**
 * The work items of one commit. The numbers its message names show at once, read on this machine.
 * For a pushed commit the work items Azure links to it are added, asked for once and kept. A commit
 * of a repo that is not on a connected Azure organisation shows nothing here.
 */
export function CommitWorkItems({
  repoId,
  sha,
  message,
  pushed
}: {
  repoId: number;
  sha: string;
  message: string;
  pushed: boolean;
}) {
  const target = useRepoWorkItems(repoId);
  const { data: linked = [] } = useCommitIssues(target, sha, pushed);
  const { link, unlink } = useCommitLinks(target);
  const [picking, setPicking] = useState(false);
  if (!target) return null;
  const linkedIds = linked.map((issue) => issue.id);
  const named = mentionedWorkItems(message).filter((id) => !linkedIds.includes(id));
  return (
    <div className='mt-3 flex flex-wrap items-center gap-1.5'>
      <span className='text-xs text-foreground-subtle'>{copy.title}</span>
      {linked.map((issue) => (
        <LinkedChip key={issue.id} issue={issue} onUnlink={() => unlink.mutate({ sha, issue })} />
      ))}
      {named.map((id) => (
        <span key={id} data-tip={copy.fromMessage} className='text-[13px]'>
          <IssueMention instanceId={target.instanceId} id={id} />
        </span>
      ))}
      {pushed ? (
        <button
          type='button'
          aria-label={copy.link}
          data-tip={copy.link}
          onClick={() => setPicking(true)}
          className='grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-surface-3 hover:text-foreground'
        >
          <FaPlus size={10} />
        </button>
      ) : (
        linked.length + named.length === 0 && (
          <span className='text-xs text-foreground-subtle'>{copy.pushFirst}</span>
        )
      )}
      <LinkWorkItemDialog
        open={picking}
        onOpenChange={setPicking}
        instanceId={target.instanceId}
        linked={linkedIds}
        pushed
        onPick={(issue) => link.mutate({ sha, issue })}
      />
    </div>
  );
}
