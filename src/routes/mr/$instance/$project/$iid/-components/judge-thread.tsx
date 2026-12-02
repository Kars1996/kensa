import { useEffect, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FaChevronDown, FaCircle, FaMagic } from 'react-icons/fa';

import { SparkLabel } from '@/components/global/spark-label';
import { Button } from '@/components/ui/button';
import { useAi } from '@/lib/ai';
import { describeError, type Note } from '@/lib/ipc';
import { forgetJudge, judgeCacheKey, judgeComment, loadJudge, type Judgeable } from '@/lib/judge';
import { onJudgeRequest } from '@/lib/judge-bus';
import { suggestionBlock, type JudgeResult, type Verdict } from '@/lib/judge-model';
import { instancesQuery, mergeRequestQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { WORK_COPY } from '@/constants';

import type { Context } from './activity';
import { NoteBody } from './suggestion-card';

const copy = WORK_COPY.judge;

/** The dot in a chip. Only a verdict that is plainly good or plainly mixed gets a colour. */
const DOT: Record<Verdict, string> = {
  valid: 'text-positive',
  partly: 'text-warning',
  unclear: 'text-foreground-subtle',
  'already-addressed': 'text-foreground-muted',
  nit: 'text-foreground-subtle'
};

/** Whether this person wrote the comment, by the sign-in name of the account the request is on. */
export function useIsMine(context: Context) {
  const { data: instances = [] } = useQuery(instancesQuery);
  const username = instances.find((item) => item.id === context.instanceId)?.username ?? '';
  return (author: { username: string }) =>
    username !== '' && author.username.toLowerCase() === username.toLowerCase();
}

/**
 * The judge of one thread or pending draft: the saved verdict, a way to ask for one, and the
 * state of that ask. The verdict is saved by head commit, so a push asks again.
 */
export function useThreadJudge(thread: Judgeable, context: Context) {
  const queryClient = useQueryClient();
  const ai = useAi();
  const { data: detail } = useQuery(
    mergeRequestQuery(context.instanceId, context.projectId, context.iid)
  );
  const headSha = detail?.headSha ?? '';
  const key = judgeCacheKey(context, thread.id, headSha);
  const [open, setOpen] = useState(false);
  const saved = useQuery({
    queryKey: ['judge', key],
    queryFn: () => loadJudge(queryClient, key),
    enabled: headSha !== '',
    staleTime: Infinity
  });
  const run = useMutation({
    mutationFn: (force: boolean) => judgeComment(queryClient, context, thread, headSha, { force }),
    onSuccess: (result) => {
      queryClient.setQueryData(['judge', key], result);
      setOpen(true);
    }
  });
  const result = saved.data ?? null;
  // A request from the menu, for this thread.
  useEffect(
    () =>
      onJudgeRequest((id) => {
        if (id === thread.id && headSha && !run.isPending) run.mutate(false);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [thread.id, headSha, run.isPending]
  );
  return {
    result,
    running: run.isPending,
    error: run.isError
      ? run.error instanceof Error
        ? run.error.message
        : describeError(run.error)
      : null,
    /** Judging is on, and the model is usable. A saved verdict still shows when it is not. */
    available: ai.on('judge') && headSha !== '',
    open,
    setOpen,
    model: ai.model,
    ask: (force = false) => run.mutate(force),
    dismiss: () => {
      forgetJudge(queryClient, key);
      queryClient.setQueryData(['judge', key], null);
      setOpen(false);
    }
  };
}

export type ThreadJudge = ReturnType<typeof useThreadJudge>;

/** The Judge button, or the verdict chip once there is one. */
export function JudgeControl({ judge, className }: { judge: ThreadJudge; className?: string }) {
  if (judge.result) {
    return (
      <button
        type='button'
        onClick={() => judge.setOpen(!judge.open)}
        aria-expanded={judge.open}
        data-tip={copy.detail}
        className={cn(
          'inline-flex h-6 items-center gap-1.5 rounded-full bg-surface-2 px-2.5 text-[11.5px] text-foreground-muted ring-1 ring-line transition-colors hover:text-foreground',
          className
        )}
      >
        <FaCircle size={6} className={DOT[judge.result.verdict]} />
        {copy.verdict[judge.result.verdict]}
        <FaChevronDown
          size={8}
          className={cn('transition-transform', judge.open && 'rotate-180')}
        />
      </button>
    );
  }
  if (!judge.available) return null;
  return (
    <Button
      variant='ghost'
      size='sm'
      className={cn('h-7 gap-1.5 text-foreground-muted', className)}
      disabled={judge.running}
      data-tip={copy.actionHint}
      onClick={() => judge.ask()}
    >
      <FaMagic size={11} style={{ color: '#E58AD0' }} />
      {judge.running ? copy.judging : copy.action}
    </Button>
  );
}

type DetailProps = {
  judge: ThreadJudge;
  result: JudgeResult;
  context: Context;
  /** The comment the verdict is about, so a suggestion can be applied to its line. */
  anchor: Note | null;
  /** Put drafted text in the reply box. Absent when there is no box. */
  onUseReply?: (text: string) => void;
};

/** What the model said: why, how to act, and whether later commits fixed it. */
export function JudgeDetail({ judge, result, context, anchor, onUseReply }: DetailProps) {
  const action = result.action;
  return (
    <div className='flex flex-col gap-2.5 bg-inset px-4 py-3 edge-b'>
      <div className='flex items-center gap-2'>
        <SparkLabel>{copy.label(judge.model)}</SparkLabel>
        <span className='text-xs text-foreground-subtle'>
          {copy.confidenceLine(copy.confidence[result.confidence])}
        </span>
        <span className='flex-1' />
        <Button
          variant='ghost'
          size='sm'
          className='h-6 px-2 text-xs'
          disabled={judge.running || !judge.available}
          onClick={() => judge.ask(true)}
        >
          {judge.running ? copy.judging : copy.again}
        </Button>
        <Button variant='ghost' size='sm' className='h-6 px-2 text-xs' onClick={judge.dismiss}>
          {copy.dismiss}
        </Button>
      </div>
      <p className='text-[13px] leading-5 text-foreground-muted'>{result.reasoning}</p>
      <p
        className={cn(
          'text-xs',
          result.addressed === 'yes' ? 'text-positive' : 'text-foreground-subtle'
        )}
      >
        {result.addressed === 'yes'
          ? copy.resolvedBy
          : result.addressed === 'no'
            ? copy.notResolved
            : copy.versionsUnknown}
      </p>
      {action.kind === 'change' && (
        <div>
          <p className='mb-1 text-xs font-medium text-foreground-subtle'>{copy.codeChange}</p>
          {anchor ? (
            <NoteBody note={{ ...anchor, body: suggestionBlock(action.code) }} context={context} />
          ) : (
            <pre className='overflow-auto rounded-lg bg-well p-2.5 font-mono text-[12px]'>
              {action.code}
            </pre>
          )}
        </div>
      )}
      {(action.kind === 'reply' || action.kind === 'ask') && (
        <div>
          <p className='mb-1 text-xs font-medium text-foreground-subtle'>
            {action.kind === 'reply' ? copy.replyDraft : copy.questionDraft}
          </p>
          <p className='rounded-lg bg-well p-2.5 text-[13px] leading-5 whitespace-pre-wrap'>
            {action.text}
          </p>
          {onUseReply && (
            <Button
              variant='secondary'
              size='sm'
              className='mt-2 h-7'
              onClick={() => onUseReply(action.text)}
            >
              {action.kind === 'reply' ? copy.useReply : copy.useQuestion}
            </Button>
          )}
        </div>
      )}
      <p className='text-[11.5px] text-foreground-subtle'>{copy.caveat}</p>
    </div>
  );
}

/** The error of a failed ask, in one quiet line. */
export function JudgeError({ judge }: { judge: ThreadJudge }) {
  if (!judge.error) return null;
  return <p className='px-4 py-1.5 text-xs text-negative'>{`${copy.failed}. ${judge.error}`}</p>;
}

/** Judge a pending comment of the user's own, with the same control and detail. */
export function DraftJudge({
  draftId,
  body,
  position,
  author,
  context
}: {
  draftId: number;
  body: string;
  position: Judgeable['position'];
  author: string;
  context: Context;
}) {
  const judge = useThreadJudge(
    { id: `draft:${draftId}`, notes: [{ author, body }], position },
    context
  );
  return (
    <>
      <span className='flex items-center gap-2'>
        <JudgeControl judge={judge} />
      </span>
      {judge.open && judge.result && (
        <div className='basis-full'>
          <JudgeDetail judge={judge} result={judge.result} context={context} anchor={null} />
        </div>
      )}
      <JudgeError judge={judge} />
    </>
  );
}
