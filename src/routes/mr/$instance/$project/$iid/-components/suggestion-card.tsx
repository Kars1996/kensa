import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FaCheck } from 'react-icons/fa';

import { Markdown } from '@/components/global/markdown';
import { Button } from '@/components/ui/button';
import { useHost } from '@/lib/hosts';
import { commands, describeError, type Note } from '@/lib/ipc';
import { mergeRequestQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { applySuggestionToText, splitSuggestions } from '../-lib/suggestions';
import type { Context } from './activity';

const copy = COPY.review.suggestion;

type CardProps = {
  note: Note;
  context: Context;
  around: { above: number; below: number } | null;
  lines: string[];
};

/** One suggested change: the lines it replaces in red, the new lines in green, and a button to apply it. */
function SuggestionCard({ note, context, around, lines }: CardProps) {
  const host = useHost(context.instanceId);
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const { data: detail } = useQuery(
    mergeRequestQuery(context.instanceId, context.projectId, context.iid)
  );
  const path = note.position?.newPath || note.position?.oldPath || '';
  const anchor = note.position?.newLine ?? null;
  const start = (host.commentRanges && note.position?.startLine) || anchor;
  const first = around && anchor !== null ? anchor - around.above : start;
  const last = around && anchor !== null ? anchor + around.below : anchor;
  const headSha = detail?.headSha ?? '';
  const { data: text } = useQuery({
    queryKey: ['mr-file', context.instanceId, context.projectId, headSha, path],
    queryFn: () =>
      commands.getMergeRequestFile(context.instanceId, context.projectId, headSha, path),
    enabled: headSha !== '' && path !== '' && first !== null
  });
  const original =
    text != null && first !== null && last !== null
      ? text.split(/\r?\n/).slice(first - 1, last)
      : null;
  const applied = original !== null && original.join('\n') === lines.join('\n');
  const open = detail?.state === 'opened';
  const apply = useMutation({
    mutationFn: async () => {
      if (text == null || first === null || last === null || !detail) return;
      const content = applySuggestionToText(text, first, last, lines);
      await commands.applySuggestion(
        context.instanceId,
        context.projectId,
        detail.row.sourceBranch,
        headSha,
        path,
        content,
        copy.message(path)
      );
    },
    onError: (error) => showError(copy.failed, describeError(error)),
    onSuccess: async () => {
      // The branch has a new commit, so everything built from the old head is stale.
      await queryClient.invalidateQueries({
        queryKey: queryKeys.mergeRequest(context.instanceId, context.projectId, context.iid)
      });
      await queryClient.invalidateQueries({ queryKey: ['mr-file'] });
    }
  });
  return (
    <div className='my-2 overflow-hidden rounded-xl bg-inset ring-1 ring-white/8'>
      <div className='flex h-9 items-center gap-2 px-3 shadow-[inset_0_-1px_0_rgba(255,255,255,.06)]'>
        <span className='text-xs font-medium text-foreground-muted'>{copy.title}</span>
        {applied && (
          <span className='inline-flex items-center gap-1 text-xs text-positive'>
            <FaCheck size={9} />
            {copy.applied}
          </span>
        )}
        <span className='flex-1' />
        {!applied && open && path && first !== null && (
          <Button
            size='sm'
            className='h-7'
            disabled={apply.isPending || text == null}
            onClick={() => apply.mutate()}
          >
            {apply.isPending ? copy.applying : copy.apply}
          </Button>
        )}
      </div>
      <div className='font-mono text-[12.5px] leading-[22px]'>
        {original?.map((line, index) => (
          <div
            key={`old-${first}-${index}`}
            className={cn('flex bg-negative/8', applied && 'opacity-40')}
          >
            <span className='w-6 shrink-0 text-center text-negative'>−</span>
            <span className='min-w-0 flex-1 pr-3 whitespace-pre-wrap'>{line}</span>
          </div>
        ))}
        {lines.map((line, index) => (
          <div key={`new-${index}`} className='flex bg-positive/8'>
            <span className='w-6 shrink-0 text-center text-positive'>+</span>
            <span className='min-w-0 flex-1 pr-3 whitespace-pre-wrap'>{line}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A comment's text, with each suggestion block drawn as a card that can be applied. */
export function NoteBody({
  note,
  context,
  className
}: {
  note: Note;
  context: Context;
  className?: string;
}) {
  const segments = splitSuggestions(note.body);
  return (
    <div className={className}>
      {segments.map((segment, index) =>
        segment.type === 'text' ? (
          segment.text.trim() ? (
            <Markdown
              key={index}
              source={segment.text}
              instanceId={context.instanceId}
              projectId={context.projectId}
              projectPath={context.projectPath}
            />
          ) : null
        ) : (
          <SuggestionCard
            key={index}
            note={note}
            context={context}
            around={segment.around}
            lines={segment.lines}
          />
        )
      )}
    </div>
  );
}
