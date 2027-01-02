import { useMemo } from 'react';

import { motion, useReducedMotion } from 'motion/react';
import { FaExternalLinkAlt, FaRegTrashAlt, FaTimes } from 'react-icons/fa';

import { Markdown } from '@/components/global/markdown';
import { WorkButtons } from '@/components/global/work-buttons';
import { IssuePeekTodos } from '@/components/personal/place-cards';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Issue } from '@/lib/bindings.gen';
import { textParts } from '@/lib/issues-model';
import { useIssueDetail } from '@/lib/issues-queries/detail';
import { keysLabel } from '@/lib/shortcuts';

import { COPY } from '@/constants';

import { eventText } from '../$instance/-components/issue-activity';
import { ageOf } from '../$instance/-components/issue-comment';
import { LabelPill, PersonAvatar } from './issue-chips';
import { PriorityIcon, StatusIcon } from './issue-icons';
import { RequestChip, StatePill } from './request-chip';

/** How many of the newest comments and changes the preview shows. */
const LATEST = 4;

function Property({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className='flex min-h-7 items-center gap-2 text-[13px]'>
      <span className='w-[76px] shrink-0 text-xs text-foreground-subtle'>{label}</span>
      <span className='flex min-w-0 items-center gap-2'>{children}</span>
    </div>
  );
}

/**
 * A preview of the issue next to the list, opened with space on a row. It reads from the saved copy
 * of the issue, so it is there at once, and it only shows: editing is on the issue's own page.
 */
export function IssuePeek({
  issue,
  onClose,
  onOpen,
  onDelete
}: {
  issue: Issue;
  onClose: () => void;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const copy = COPY.issues.peek;
  const detail = COPY.issues.detail;
  const reduce = useReducedMotion();
  const { data, isPending, error } = useIssueDetail(issue.instanceId, issue.id);

  const latest = useMemo(() => {
    if (!data) return [];
    return [
      ...data.comments.map((comment) => ({
        id: `c-${comment.id}`,
        at: comment.createdAt,
        text: `${comment.author.name}: ${comment.body.replace(/\s+/g, ' ').trim()}`
      })),
      ...data.events.map((event) => ({
        id: `e-${event.id}`,
        at: event.at,
        text: eventText(event)
      }))
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, LATEST);
  }, [data]);

  const texts = data ? textParts(data, copy.description).filter((part) => part.body.trim()) : [];

  return (
    <motion.aside
      role='complementary'
      aria-label={copy.label}
      initial={{ opacity: 0, x: reduce ? 0 : 16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: reduce ? 0 : 16 }}
      transition={{ duration: reduce ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
      className='absolute inset-y-0 right-0 z-10 flex w-[400px] max-w-[85%] flex-col bg-popover shadow-[-12px_0_32px_rgba(0,0,0,.35),inset_1px_0_0_rgba(255,255,255,.08)]'
    >
      <header className='flex h-12 shrink-0 items-center gap-2 px-4 shadow-[inset_0_-1px_0_rgba(255,255,255,.06)]'>
        <span className='font-mono text-xs text-foreground-subtle'>{issue.key}</span>
        <span className='flex-1' />
        <WorkButtons
          target={{
            kind: 'issue',
            instanceId: issue.instanceId,
            id: issue.id,
            key: issue.key,
            title: issue.title,
            issueKind: issue.kind,
            project: issue.project
          }}
          subject={{ kind: 'issue', instanceId: issue.instanceId, id: issue.id }}
        />
        <Button variant='ghost' size='sm' onClick={onOpen}>
          <FaExternalLinkAlt size={10} />
          {copy.open}
          <kbd className='ml-1 rounded bg-white/8 px-1 font-sans text-[11px]'>↵</kbd>
        </Button>
        <button
          type='button'
          aria-label={COPY.issues.row.delete}
          data-tip={COPY.issues.row.delete}
          onClick={onDelete}
          className='grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/8 hover:text-negative motion-reduce:transition-none'
        >
          <FaRegTrashAlt size={12} />
        </button>
        <button
          type='button'
          aria-label={copy.close}
          data-tip={`${copy.close} (${keysLabel('escape')})`}
          onClick={onClose}
          className='grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/8 hover:text-foreground motion-reduce:transition-none'
        >
          <FaTimes size={12} />
        </button>
      </header>
      <div className='flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4'>
        <h2 className='text-[17px] leading-6 font-semibold tracking-[-0.01em]'>{issue.title}</h2>
        <div className='flex flex-col'>
          <Property label={detail.status}>
            <StatusIcon category={issue.category} />
            {issue.state}
          </Property>
          <Property label={detail.priority}>
            <PriorityIcon priority={issue.priority} />
            {COPY.issues.priorities[issue.priority]}
          </Property>
          <Property label={detail.assignee}>
            <PersonAvatar person={issue.assignee} instanceId={issue.instanceId} size={18} />
            <span className='truncate'>{issue.assignee?.name ?? detail.unassigned}</span>
          </Property>
          <Property label={detail.labels}>
            {issue.labels.length > 0 ? (
              <span className='flex flex-wrap gap-1.5'>
                {issue.labels.map((label) => (
                  <LabelPill key={label.name} label={label} />
                ))}
              </span>
            ) : (
              <span className='text-foreground-subtle'>{detail.noLabels}</span>
            )}
          </Property>
          <Property label={detail.iteration}>
            <span className='truncate'>{issue.iteration ?? detail.noIteration}</span>
          </Property>
          <Property label={detail.estimate}>
            {issue.estimate === null ? (
              <span className='text-foreground-subtle'>{detail.noEstimate}</span>
            ) : (
              COPY.issues.estimate(issue.estimate)
            )}
          </Property>
          <Property label={detail.project}>{issue.project}</Property>
          {issue.linkedRequests > 0 && (
            <Property label={detail.requests}>
              <RequestChip issue={issue} requests={data?.requests} />
              {data && issue.requestState !== 'none' && issue.requestState !== 'unknown' && (
                <StatePill state={issue.requestState} />
              )}
            </Property>
          )}
        </div>
        <IssuePeekTodos
          instanceId={issue.instanceId}
          id={issue.id}
          issueRef={issue.key}
          title={issue.title}
          requests={data?.requests}
        />
        {texts.map((text) => (
          <section key={text.name} aria-label={text.name}>
            <h3 className='mb-1.5 text-xs font-medium text-foreground-subtle'>{text.name}</h3>
            <Markdown
              source={text.body}
              instanceId={issue.instanceId}
              projectId={0}
              projectPath={issue.project}
            />
          </section>
        ))}
        {texts.length === 0 && (
          <section aria-label={copy.description}>
            <h3 className='mb-1.5 text-xs font-medium text-foreground-subtle'>
              {copy.description}
            </h3>
            {data ? (
              <p className='text-[13px] text-foreground-subtle'>{copy.noDescription}</p>
            ) : error ? (
              <p className='text-[13px] text-foreground-subtle'>{copy.failed}</p>
            ) : (
              <div aria-busy={isPending} className='flex flex-col gap-2'>
                <Skeleton className='h-3 w-full bg-white/6' />
                <Skeleton className='h-3 w-4/5 bg-white/6' />
              </div>
            )}
          </section>
        )}
        <section aria-label={copy.activity}>
          <h3 className='mb-1.5 text-xs font-medium text-foreground-subtle'>{copy.activity}</h3>
          {latest.length === 0 ? (
            <p className='text-[13px] text-foreground-subtle'>
              {data ? copy.noActivity : copy.loading}
            </p>
          ) : (
            <ul className='flex flex-col gap-1.5'>
              {latest.map((entry) => (
                <li key={entry.id} className='flex gap-2 text-[12.5px] text-foreground-muted'>
                  <span className='line-clamp-2 min-w-0 flex-1'>{entry.text}</span>
                  <time
                    dateTime={entry.at}
                    className='shrink-0 text-foreground-subtle tabular-nums'
                  >
                    {ageOf(entry.at)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </motion.aside>
  );
}
