import { useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import { FindingBody } from '@/components/global/ai-finding';
import { Card } from '@/components/global/card';
import { SparkLabel } from '@/components/global/spark-label';
import { Button } from '@/components/ui/button';
import { useAi } from '@/lib/ai';
import { prepareDiff } from '@/lib/ai-input';
import { loadReview, reviewKey, reviewMergeRequest, type Finding } from '@/lib/ai-review';
import { hostOf } from '@/lib/hosts';
import { describeError } from '@/lib/ipc';
import { mrKeyOf } from '@/lib/keys';
import { instancesQuery, mergeRequestPatchQuery, mergeRequestQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { useReviewActions } from '../-lib/use-review-actions';

const copy = COPY.mr.review;

type Ids = { instanceId: number; projectId: number; iid: number; headSha: string };

const FENCE = '```';

function FindingRow({
  finding,
  ids,
  onDismiss
}: {
  finding: Finding;
  ids: Ids;
  onDismiss: () => void;
}) {
  const { data: detail } = useQuery(mergeRequestQuery(ids.instanceId, ids.projectId, ids.iid));
  const { data: instances = [] } = useQuery(instancesQuery);
  const host = hostOf(instances.find((item) => item.id === ids.instanceId));
  const { draft, comment } = useReviewActions(ids.instanceId, ids.projectId, ids.iid);
  const [sent, setSent] = useState(false);
  const post = () => {
    if (!detail) return;
    const body = [
      `**${finding.title}**`,
      finding.detail,
      finding.suggestion ? `${FENCE}suggestion\n${finding.suggestion}\n${FENCE}` : ''
    ]
      .filter(Boolean)
      .join('\n\n');
    const position = {
      kind: 'line' as const,
      oldPath: finding.file,
      newPath: finding.file,
      oldLine: null,
      newLine: finding.line,
      startLine: null,
      baseSha: detail.baseSha,
      startSha: detail.startSha,
      headSha: detail.headSha
    };
    // GitLab keeps it in the pending review. GitHub has no pending comments here, so it goes out.
    (host.draftNotes ? draft : comment).mutate(
      { body, position },
      { onSuccess: () => setSent(true) }
    );
  };
  const busy = draft.isPending || comment.isPending;
  return (
    <li className='flex flex-col gap-2 px-4 py-3'>
      <FindingBody finding={finding} />
      <div className='flex items-center gap-2'>
        <Button variant='secondary' size='sm' disabled={busy || sent || !detail} onClick={post}>
          {sent ? copy.posted : host.draftNotes ? copy.addDraft : copy.comment}
        </Button>
        <Button variant='ghost' size='sm' onClick={onDismiss}>
          {copy.dismiss}
        </Button>
      </div>
    </li>
  );
}

/**
 * A second pair of eyes from the user's own model. It reads the diff, may look at a few other parts
 * of the code, and every finding is checked against the real file before it is shown. Nothing is
 * posted until the reviewer chooses to turn a finding into a comment.
 */
export function ReviewPanel(ids: Ids) {
  const ai = useAi();
  const queryClient = useQueryClient();
  const mrKey = mrKeyOf(ids);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const { data: patch } = useQuery({
    ...mergeRequestPatchQuery(ids.instanceId, ids.projectId, ids.iid, ids.headSha),
    enabled: ids.headSha !== '' && ai.on('review')
  });
  if (!ai.on('review')) return null;
  // Reading the cache through `ai` makes this render again when a review is saved.
  void ai.cached(reviewKey(mrKey));
  const saved = loadReview(queryClient, mrKey);
  const current = saved && saved.sha === ids.headSha ? saved : null;
  const tooBig = patch ? prepareDiff(queryClient, patch).tooBig : null;
  const run = async () => {
    setError(null);
    setStatus(copy.reading);
    setDismissed(new Set());
    try {
      await reviewMergeRequest({ queryClient, ...ids, onStatus: setStatus });
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setStatus(null);
    }
  };
  const shown = current?.findings.filter((finding) => !dismissed.has(finding.id)) ?? [];
  return (
    <Card
      title={copy.title}
      meta={current ? copy.count(shown.length) : undefined}
      action={current ? <SparkLabel>{copy.writtenBy(ai.model)}</SparkLabel> : undefined}
    >
      {!current ? (
        <div className='flex flex-col gap-2 px-4 py-3'>
          <p className='text-[13.5px] leading-5 text-foreground-muted'>{copy.intro}</p>
          <div className='flex items-center gap-3'>
            <Button
              variant='secondary'
              size='sm'
              disabled={status !== null || !patch || !!tooBig}
              onClick={() => void run()}
            >
              {status ?? copy.run}
            </Button>
            {(error ?? tooBig) && (
              <span className='text-xs text-foreground-subtle'>{error ?? tooBig}</span>
            )}
          </div>
        </div>
      ) : (
        <>
          {shown.length === 0 ? (
            <p className='px-4 py-3 text-[13.5px] text-foreground-muted'>{copy.nothing}</p>
          ) : (
            <ul className='divide-y divide-white/6'>
              {shown.map((finding) => (
                <FindingRow
                  key={finding.id}
                  finding={finding}
                  ids={ids}
                  onDismiss={() => setDismissed((old) => new Set(old).add(finding.id))}
                />
              ))}
            </ul>
          )}
          <div className='flex items-center gap-3 border-t border-white/6 px-4 py-2.5 text-xs text-foreground-subtle'>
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
    </Card>
  );
}
