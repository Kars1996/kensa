import type { MergeRequestDetail } from '@/lib/ipc';
import type { SoundEvent } from '@/lib/sound';

const RUNNING = ['running', 'pending'];

/**
 * The sound for what changed between two loads of one request, or null. Only requests the user
 * wrote or reviews count, and approvals and change requests only on their own. `me` is the
 * user's name on the host, so their own approval stays quiet. When several things changed at
 * once, the most final one wins.
 */
export function requestSound(
  before: MergeRequestDetail,
  after: MergeRequestDetail,
  me: string | undefined
): SoundEvent | null {
  const mine = after.row.reason === 'mine';
  if (!mine && !after.row.reviewing) return null;

  if (before.state !== 'merged' && after.state === 'merged') return 'merged';

  const wasRunning = before.pipelineStatus !== null && RUNNING.includes(before.pipelineStatus);
  if (wasRunning && after.pipelineStatus === 'failed') return 'pipelineFailed';
  if (wasRunning && after.pipelineStatus === 'success') return 'pipelinePassed';

  if (!mine) return null;
  const others = (detail: MergeRequestDetail, votes: string[]) =>
    detail.reviewerVotes.filter(
      (v) => !v.team && votes.includes(v.vote) && v.person.username !== me
    ).length;
  const approvedBy = (detail: MergeRequestDetail) =>
    (detail.approvals?.approvedBy ?? []).filter((p) => p.username !== me).length;

  const approvals = Math.max(
    others(after, ['approved', 'approvedWithSuggestions']),
    approvedBy(after)
  );
  const wasApproved = Math.max(
    others(before, ['approved', 'approvedWithSuggestions']),
    approvedBy(before)
  );
  if (approvals > wasApproved) return 'approved';
  if (others(after, ['rejected', 'waiting']) > others(before, ['rejected', 'waiting'])) {
    return 'changes';
  }
  return null;
}
