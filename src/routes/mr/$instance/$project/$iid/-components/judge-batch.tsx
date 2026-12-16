import { useEffect, useRef, useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FaMagic } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import { useSetting } from '@/hooks/use-setting';
import { useAi } from '@/lib/ai';
import { aiSkipReason } from '@/lib/ai-input';
import type { Discussion } from '@/lib/ipc';
import { onJudgeRequest } from '@/lib/judge-bus';
import { mrKeyOf } from '@/lib/keys';
import { mergeRequestQuery } from '@/lib/queries';

import { WORK_COPY } from '@/constants';

import { judgeCacheKey, judgeComment, type Judgeable } from '../-lib/judge';
import { runPool, summarize, type JudgeResult } from '../-lib/judge-model';
import type { Context } from './activity';
import { useIsMine } from './judge-thread';

const copy = WORK_COPY.judge.batch;
/** Two at a time, so a batch does not flood the user's model or its rate limit. */
const CONCURRENCY = 2;

// A request opened twice at one head commit is judged on its own once.
const autoRan = new Set<string>();

export const toJudgeable = (discussion: Discussion): Judgeable => ({
  id: discussion.id,
  notes: discussion.notes.map((note) => ({
    author: note.author.name,
    body: note.body,
    createdAt: note.createdAt
  })),
  position: discussion.notes[0]?.position ?? null
});

type Summary = { text: string };

/**
 * "Judge all open threads" for the Activity header. It judges the open threads other people wrote,
 * two at a time and up to the limit in Settings. Verdicts are saved by thread and head commit, so
 * a second run only asks about what changed. It can also run by itself when a request opens.
 */
export function JudgeBatch({
  context,
  discussions
}: {
  context: Context;
  discussions: Discussion[];
}) {
  const queryClient = useQueryClient();
  const ai = useAi();
  const isMine = useIsMine(context);
  const [max] = useSetting('judgeMaxThreads');
  const [auto] = useSetting('judgeAuto');
  const { data: detail } = useQuery(
    mergeRequestQuery(context.instanceId, context.projectId, context.iid)
  );
  const headSha = detail?.headSha ?? '';
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const stopped = useRef(false);
  const running = progress !== null;

  const candidates = discussions.filter((discussion) => {
    const first = discussion.notes[0];
    if (!first || first.system || !discussion.resolvable || discussion.resolved) return false;
    if (isMine(first.author)) return false;
    const path = first.position?.newPath || first.position?.oldPath || '';
    return path !== '' && !aiSkipReason(path);
  });

  const run = async () => {
    if (running || !headSha) return;
    if (candidates.length === 0) {
      setSummary({ text: copy.none });
      return;
    }
    stopped.current = false;
    const items = candidates.slice(0, max);
    setSummary(null);
    setProgress({ done: 0, total: items.length });
    const results = await runPool(
      items,
      CONCURRENCY,
      async (discussion) => {
        const result = await judgeComment(queryClient, context, toJudgeable(discussion), headSha);
        queryClient.setQueryData(['judge', judgeCacheKey(context, discussion.id, headSha)], result);
        return result;
      },
      {
        stopped: () => stopped.current,
        onDone: (done, total) => setProgress({ done, total })
      }
    );
    const judged: JudgeResult[] = results.flatMap((entry) => (entry?.ok ? [entry.value] : []));
    const counts = summarize(judged);
    const text = [
      copy.summary(counts.valid, counts.addressed, judged.length),
      candidates.length > items.length ? copy.capped(items.length, candidates.length) : ''
    ]
      .filter(Boolean)
      .join(' ');
    setProgress(null);
    setSummary({ text });
  };
  // The latest run function is read through a ref, so the listeners below never hold a stale one.
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });

  useEffect(
    () =>
      onJudgeRequest((id) => {
        if (id === null) void runRef.current();
      }),
    []
  );

  const autoKey = `${mrKeyOf(context)}:${headSha}`;
  const ready = ai.on('judge') && headSha !== '' && candidates.length > 0;
  useEffect(() => {
    if (!auto || !ready || autoRan.has(autoKey)) return;
    autoRan.add(autoKey);
    void runRef.current();
  }, [auto, ready, autoKey]);

  if (!ai.on('judge')) return null;
  return (
    <div className='flex min-w-0 items-center gap-2'>
      {summary && !running && (
        <span className='min-w-0 truncate text-xs text-foreground-subtle' data-tip={summary.text}>
          {summary.text}
        </span>
      )}
      {running ? (
        <>
          <span className='text-xs text-foreground-muted tabular-nums'>
            {copy.running(progress.done, progress.total)}
          </span>
          <Button
            variant='ghost'
            size='sm'
            className='h-7'
            onClick={() => {
              stopped.current = true;
            }}
          >
            {copy.stop}
          </Button>
        </>
      ) : (
        <Button
          variant='ghost'
          size='sm'
          className='h-7 gap-1.5 text-foreground-muted'
          onClick={() => void run()}
        >
          <FaMagic size={11} style={{ color: '#E58AD0' }} />
          {copy.all}
        </Button>
      )}
    </div>
  );
}
