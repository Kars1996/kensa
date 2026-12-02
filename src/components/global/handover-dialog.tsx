import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { save } from '@tauri-apps/plugin-dialog';
import { FaCheck, FaRegCopy } from 'react-icons/fa';

import { SparkLabel } from '@/components/global/spark-label';
import { toast } from '@/components/global/toaster';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { closeHandover, useHandoverState } from '@/hooks/use-handover';
import { useRefMark } from '@/hooks/use-ref-mark';
import { useSetting } from '@/hooks/use-setting';
import { useAi } from '@/lib/ai';
import {
  collectFacts,
  handoverMarkdown,
  narrativeKey,
  savedNarrative,
  subjectKey,
  writeNarrative,
  type HandoverSubject
} from '@/lib/handover';
import { commands, describeError } from '@/lib/ipc';
import { useIssueFixtures } from '@/lib/issues-queries';

import { WORK_COPY } from '@/constants';

const copy = WORK_COPY.handoverDialog;

/** The dialog behind every "Handover" button. Mount it once, in the root route. */
export function HandoverDialog() {
  const { open, subject } = useHandoverState();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeHandover()}>
      <DialogContent className='max-h-[86vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-[720px]'>
        {open && subject && <Body key={subjectKey(subject)} subject={subject} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ subject }: { subject: HandoverSubject }) {
  const queryClient = useQueryClient();
  const mark = useRefMark();
  const fixtures = useIssueFixtures();
  const ai = useAi();
  const [sections] = useSetting('handoverSections');
  const collected = useQuery({
    queryKey: ['handover', subjectKey(subject)],
    queryFn: () => collectFacts(queryClient, subject, fixtures, mark),
    staleTime: 0,
    gcTime: 0
  });
  const facts = collected.data?.facts;
  const instant = facts ? handoverMarkdown(facts, sections) : '';
  const key = collected.data ? narrativeKey(subject, collected.data.version) : '';
  const [typed, setTyped] = useState<string | null>(null);
  const [showAi, setShowAi] = useState(true);
  const saved = key ? savedNarrative(queryClient, key) : null;
  const narrative = typed ?? saved;
  const text = narrative && showAi ? narrative : instant;
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const write = useMutation({
    mutationFn: () => writeNarrative(queryClient, instant, key),
    onSuccess: (answer) => {
      setTyped(answer);
      setShowAi(true);
    }
  });

  const copyText = () => {
    void navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  const saveFile = async () => {
    const path = await save({
      title: copy.saveTitle,
      defaultPath: `handover-${(facts?.mark ?? 'note').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '')}.md`,
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    });
    if (!path) return;
    try {
      await commands.saveTextFile(path, text);
      toast(copy.saved(path));
    } catch (error) {
      toast(`${copy.saveFailed}. ${describeError(error)}`, { tone: 'error' });
    }
  };
  const post = useMutation({
    mutationFn: async () => {
      const target = collected.data?.post;
      if (!target) return;
      if (target.kind === 'request') {
        await commands.postComment(target.instanceId, target.projectId, target.iid, text, null);
      } else {
        await commands.addIssueComment(target.instanceId, target.id, text);
      }
    },
    onSuccess: () => {
      setConfirming(false);
      toast(copy.posted);
      void queryClient.invalidateQueries({ queryKey: ['discussions'] });
    },
    onError: (error) => {
      setConfirming(false);
      toast(`${copy.postFailed}. ${describeError(error)}`, { tone: 'error' });
    }
  });

  const aiOn = ai.ready;
  const heading =
    subject.kind === 'request'
      ? copy.forRequest(facts?.mark ?? '')
      : subject.kind === 'issue'
        ? copy.forIssue(facts?.mark ?? '')
        : copy.forBranch(subject.branch);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription className='truncate'>
          {facts ? `${heading}. ${facts.title}` : heading}
        </DialogDescription>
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
            <div className='flex flex-wrap items-center gap-2 text-xs text-foreground-subtle'>
              {narrative && showAi ? (
                <SparkLabel>{copy.aiLabel(ai.model)}</SparkLabel>
              ) : (
                <span>{copy.instantHint}</span>
              )}
              {narrative && (
                <button
                  type='button'
                  onClick={() => setShowAi((value) => !value)}
                  className='underline-offset-2 hover:text-foreground hover:underline'
                >
                  {showAi ? copy.showInstant : copy.withAi}
                </button>
              )}
              {facts.missing.length > 0 && <span className='text-warning'>{copy.offlineNote}</span>}
            </div>
            <pre
              aria-label={copy.title}
              className='min-h-40 flex-1 overflow-auto rounded-[12px] bg-inset p-3.5 font-mono text-[12px] leading-[19px] whitespace-pre-wrap text-foreground-muted ring-1 ring-line'
            >
              {text}
            </pre>
            {write.isError && (
              <p className='text-xs text-negative'>
                {write.error instanceof Error && write.error.message
                  ? write.error.message
                  : copy.aiFailed}
              </p>
            )}
          </>
        )}
      </div>
      <DialogFooter className='items-center sm:justify-between'>
        {confirming ? (
          <>
            <p className='text-[13px] text-foreground-muted'>
              <span className='font-medium text-foreground'>{copy.postConfirmTitle}</span>{' '}
              {copy.postConfirmBody(collected.data?.post?.label ?? '')}
            </p>
            <div className='flex gap-2'>
              <Button variant='ghost' size='sm' onClick={() => setConfirming(false)}>
                {WORK_COPY.flow.cancel}
              </Button>
              <Button size='sm' disabled={post.isPending} onClick={() => post.mutate()}>
                {copy.postConfirm}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className='flex flex-wrap items-center gap-2'>
              <Button
                variant='secondary'
                size='sm'
                disabled={!text}
                onClick={copyText}
                data-tip={copy.copy}
              >
                {copied ? <FaCheck size={11} className='text-positive' /> : <FaRegCopy size={12} />}
                {copied ? copy.copied : copy.copy}
              </Button>
              <Button
                variant='secondary'
                size='sm'
                disabled={!text}
                onClick={() => void saveFile()}
              >
                {copy.save}
              </Button>
              {collected.data?.post && (
                <Button
                  variant='secondary'
                  size='sm'
                  disabled={!text}
                  onClick={() => setConfirming(true)}
                >
                  {copy.post}
                </Button>
              )}
            </div>
            <div className='flex items-center gap-2'>
              <Button
                size='sm'
                variant='secondary'
                disabled={!facts || write.isPending || !aiOn}
                data-tip={aiOn ? copy.aiHint : copy.aiOff}
                onClick={() => write.mutate()}
              >
                {write.isPending ? copy.writing : copy.withAi}
              </Button>
              <Button size='sm' variant='ghost' onClick={closeHandover}>
                {copy.close}
              </Button>
            </div>
          </>
        )}
      </DialogFooter>
    </>
  );
}
