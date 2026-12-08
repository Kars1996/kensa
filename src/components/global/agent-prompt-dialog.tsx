import { useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FaCheck, FaRegCopy } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { closeAgentPrompt, useAgentPromptState } from '@/hooks/use-agent-prompt';
import { useRefMark } from '@/hooks/use-ref-mark';
import { useSetting } from '@/hooks/use-setting';
import { agentPromptText, collectPromptFacts, type AgentPromptSubject } from '@/lib/agent-prompt';
import { describeError } from '@/lib/ipc';

import { WORK_COPY } from '@/constants';

const copy = WORK_COPY.agentPrompt;

/** The preview behind "Copy comments as a prompt". Mount it once, in the root route. */
export function AgentPromptDialog() {
  const { open, subject } = useAgentPromptState();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeAgentPrompt()}>
      <DialogContent className='max-h-[86vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-[720px]'>
        {open && subject && (
          <Body
            key={`${subject.instanceId}:${subject.projectId}:${subject.iid}`}
            subject={subject}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Body({ subject }: { subject: AgentPromptSubject }) {
  const queryClient = useQueryClient();
  const mark = useRefMark();
  const [header] = useSetting('agentPromptHeader');
  const [footer] = useSetting('agentPromptFooter');
  const [includeResolved] = useSetting('agentPromptResolved');
  const [includeDrafts] = useSetting('agentPromptDrafts');
  const [copied, setCopied] = useState(false);
  const markText = mark(subject.instanceId, subject.iid);
  const collected = useQuery({
    queryKey: ['agent-prompt', subject.instanceId, subject.projectId, subject.iid],
    queryFn: () => collectPromptFacts(queryClient, subject, markText),
    staleTime: 0,
    gcTime: 0
  });
  const facts = collected.data;
  const text = facts
    ? agentPromptText(facts, { header, footer, includeResolved, includeDrafts })
    : '';
  const shownThreads = facts
    ? facts.threads.filter((thread) => includeResolved || !thread.resolved).length
    : 0;
  const shownDrafts = facts && includeDrafts ? facts.drafts.length : 0;

  const copyText = () => {
    void navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription className='truncate'>{copy.description(markText)}</DialogDescription>
      </DialogHeader>
      <div className='flex min-h-0 flex-col gap-2.5 overflow-hidden'>
        {collected.isPending && (
          <p className='text-[13px] text-foreground-muted'>{copy.gathering}</p>
        )}
        {collected.isError && (
          <p className='text-[13px] text-negative'>{describeError(collected.error)}</p>
        )}
        {facts && (
          <>
            <p className='text-xs text-foreground-subtle'>
              {shownThreads + shownDrafts === 0
                ? copy.nothing
                : copy.counts(shownThreads, shownDrafts)}
            </p>
            <pre
              aria-label={copy.title}
              className='min-h-40 flex-1 overflow-auto rounded-[12px] bg-inset p-3.5 font-mono text-[12px] leading-[19px] whitespace-pre-wrap text-foreground-muted ring-1 ring-line'
            >
              {text}
            </pre>
          </>
        )}
      </div>
      <DialogFooter className='items-center sm:justify-between'>
        <Button variant='secondary' size='sm' disabled={!text} onClick={copyText}>
          {copied ? <FaCheck size={11} className='text-positive' /> : <FaRegCopy size={12} />}
          {copied ? copy.copied : copy.copy}
        </Button>
        <Button size='sm' variant='ghost' onClick={closeAgentPrompt}>
          {copy.close}
        </Button>
      </DialogFooter>
    </>
  );
}
