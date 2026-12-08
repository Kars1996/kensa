import { FaLaptopCode, FaRegCopy, FaRegStickyNote } from 'react-icons/fa';

import { openAgentPrompt } from '@/hooks/use-agent-prompt';
import { openHandover } from '@/hooks/use-handover';
import { openWorkFlow } from '@/hooks/use-work-flow';
import type { HandoverSubject } from '@/lib/handover';
import { cn } from '@/lib/utils';
import type { WorkTarget } from '@/lib/work-flow-model';

import { WORK_COPY } from '@/constants';

const BUTTON =
  'grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/6 hover:text-foreground';

/** The header buttons of a request or an issue: go to its branch, and write its handover note. */
export function WorkButtons({
  target,
  subject,
  className
}: {
  target: WorkTarget;
  subject: HandoverSubject;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex items-center', className)}>
      <button
        type='button'
        onClick={() => openWorkFlow(target)}
        data-tip={WORK_COPY.workOnHint}
        aria-label={WORK_COPY.workOn}
        className={BUTTON}
      >
        <FaLaptopCode size={13} />
      </button>
      <button
        type='button'
        onClick={() => openHandover(subject)}
        data-tip={WORK_COPY.handoverHint}
        aria-label={WORK_COPY.handover}
        className={BUTTON}
      >
        <FaRegStickyNote size={13} />
      </button>
      {subject.kind === 'request' && (
        <button
          type='button'
          onClick={() =>
            openAgentPrompt({
              instanceId: subject.instanceId,
              projectId: subject.projectId,
              iid: subject.iid
            })
          }
          data-tip={WORK_COPY.agentPrompt.hint}
          aria-label={WORK_COPY.agentPrompt.action}
          className={BUTTON}
        >
          <FaRegCopy size={13} />
        </button>
      )}
    </span>
  );
}
