import { useState } from 'react';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FaCheck, FaChevronDown, FaChevronRight } from 'react-icons/fa';

import { SparkLabel } from '@/components/global/spark-label';
import { Button } from '@/components/ui/button';
import { useAi } from '@/lib/ai';
import { suggestResolution, suggestSkipReason, type Suggestion } from '@/lib/ai-conflicts';
import type { Segment } from '@/lib/bindings.gen';
import {
  plainLine,
  resolvedText,
  toLines,
  type ConflictSegment,
  type Resolution
} from '@/lib/conflicts';
import { describeError } from '@/lib/ipc';
import { cn } from '@/lib/utils';

import { CONFLICT_COPY } from '@/constants';

import { ResultEditor } from './result-editor';

const copy = CONFLICT_COPY.hunk;

type Props = {
  conflict: ConflictSegment;
  index: number;
  total: number;
  path: string;
  segments: Segment[];
  resolution: Resolution | undefined;
  active: boolean;
  onActivate: () => void;
  onResolve: (resolution: Resolution | null) => void;
};

/** One side of a conflict, in the colours of the diff view: your branch in blue, the target in amber. */
function Side({
  title,
  lines,
  tone
}: {
  title: string;
  lines: string[];
  tone: 'source' | 'target' | 'base';
}) {
  return (
    <div
      className={cn(
        'min-w-0 overflow-hidden rounded-[8px] ring-1',
        tone === 'source' && 'bg-info/8 ring-info/25',
        tone === 'target' && 'bg-warning/8 ring-warning/25',
        tone === 'base' && 'bg-surface-1 ring-line-subtle'
      )}
    >
      <div className='px-3 py-1.5 text-[11px] font-medium tracking-[0.06em] text-foreground-muted uppercase'>
        {title}
      </div>
      <pre className='overflow-x-auto px-3 pb-2 font-mono text-[12.5px] leading-5'>
        {lines.length === 0 ? (
          <span className='text-foreground-subtle'>{copy.empty}</span>
        ) : (
          lines.map((line, position) => <div key={position}>{plainLine(line) || ' '}</div>)
        )}
      </pre>
    </div>
  );
}

/** A suggestion from the user's model, shown as a preview and applied only on a click. */
function Suggest({
  path,
  segments,
  conflict,
  onApply
}: {
  path: string;
  segments: Segment[];
  conflict: ConflictSegment;
  onApply: (text: string) => void;
}) {
  const queryClient = useQueryClient();
  const ai = useAi();
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const skip = suggestSkipReason(path, conflict);
  const ask = useMutation({
    mutationFn: () => suggestResolution(queryClient, path, segments, conflict),
    onSuccess: setSuggestion
  });
  if (!ai.on('conflicts')) return null;
  if (skip) return <p className='text-xs text-foreground-subtle'>{copy.suggestSkipped(skip)}</p>;
  return (
    <div className='flex flex-col gap-2'>
      {!suggestion && (
        <div className='flex items-center gap-2'>
          <Button
            variant='secondary'
            size='sm'
            disabled={ask.isPending}
            onClick={() => ask.mutate()}
            data-tip={copy.suggestHint}
          >
            {ask.isPending ? copy.suggesting : copy.suggest}
          </Button>
          {ask.isSuccess && !ask.data && (
            <span className='text-xs text-negative'>{copy.suggestFailed}</span>
          )}
          {ask.isError && <span className='text-xs text-negative'>{describeError(ask.error)}</span>}
        </div>
      )}
      {suggestion && (
        <div className='flex flex-col gap-2 rounded-[10px] bg-surface-1 p-3 ring-1 ring-line'>
          <SparkLabel onDismiss={() => setSuggestion(null)}>
            {copy.suggested} · {copy.confidence[suggestion.confidence]} · {copy.writtenBy(ai.model)}
          </SparkLabel>
          {suggestion.explanation && (
            <p className='text-[13px] text-foreground-muted'>{suggestion.explanation}</p>
          )}
          <pre className='overflow-x-auto rounded-[8px] bg-well px-3 py-2 font-mono text-[12.5px] leading-5'>
            {suggestion.merged || copy.empty}
          </pre>
          <div className='flex gap-2'>
            <Button
              size='sm'
              onClick={() => {
                onApply(
                  suggestion.merged.endsWith('\n') ? suggestion.merged : `${suggestion.merged}\n`
                );
                setSuggestion(null);
              }}
            >
              {copy.apply}
            </Button>
            <Button variant='ghost' size='sm' onClick={() => setSuggestion(null)}>
              {copy.dismiss}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** One conflict with its two sides, an optional ancestor, the buttons and the result. */
export function ConflictHunk({
  conflict,
  index,
  total,
  path,
  segments,
  resolution,
  active,
  onActivate,
  onResolve
}: Props) {
  const [showBase, setShowBase] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const settled = resolvedText(conflict, resolution);
  const startEdit = () => {
    setDraft(settled ?? conflict.source.join(''));
    setEditing(true);
  };
  return (
    <section
      data-conflict={conflict.id}
      aria-label={copy.title(index, total)}
      onClick={onActivate}
      className={cn(
        'flex flex-col gap-3 rounded-[12px] bg-surface-1 p-3 ring-1 transition-colors motion-reduce:transition-none',
        active ? 'ring-2 ring-ring/60' : 'ring-line-subtle'
      )}
    >
      <header className='flex flex-wrap items-center gap-2'>
        <span className='text-[13px] font-medium'>{copy.title(index, total)}</span>
        <span className='text-xs text-foreground-subtle'>{copy.line(conflict.startLine)}</span>
        {resolution && (
          <span className='chip inline-flex items-center gap-1 text-positive'>
            <FaCheck size={9} />
            {copy.chosen[resolution.choice]}
          </span>
        )}
        <span className='flex-1' />
        {conflict.base ? (
          <button
            type='button'
            onClick={() => setShowBase((value) => !value)}
            className='inline-flex items-center gap-1 text-xs text-foreground-subtle hover:text-foreground'
          >
            {showBase ? <FaChevronDown size={9} /> : <FaChevronRight size={9} />}
            {showBase ? copy.hideBase : copy.showBase}
          </button>
        ) : (
          <span className='text-xs text-foreground-subtle'>{copy.noBase}</span>
        )}
      </header>
      {showBase && conflict.base && <Side title={copy.base} lines={conflict.base} tone='base' />}
      <div className='grid grid-cols-2 gap-3 max-[900px]:grid-cols-1'>
        <Side
          title={`${copy.source} · ${conflict.sourceLabel}`}
          lines={conflict.source}
          tone='source'
        />
        <Side
          title={`${copy.target} · ${conflict.targetLabel}`}
          lines={conflict.target}
          tone='target'
        />
      </div>
      <div className='flex flex-wrap items-center gap-2'>
        <Button
          size='sm'
          variant={resolution?.choice === 'source' ? 'default' : 'secondary'}
          onClick={() => onResolve({ choice: 'source' })}
        >
          {copy.acceptSource}
        </Button>
        <Button
          size='sm'
          variant={resolution?.choice === 'target' ? 'default' : 'secondary'}
          onClick={() => onResolve({ choice: 'target' })}
        >
          {copy.acceptTarget}
        </Button>
        <Button
          size='sm'
          variant={resolution?.choice === 'both' ? 'default' : 'secondary'}
          onClick={() => onResolve({ choice: 'both' })}
        >
          {copy.acceptBoth}
        </Button>
        <Button size='sm' variant='ghost' onClick={startEdit}>
          {copy.edit}
        </Button>
        {resolution && (
          <Button size='sm' variant='ghost' onClick={() => onResolve(null)}>
            {copy.revert}
          </Button>
        )}
      </div>
      {editing && (
        <div className='flex flex-col gap-2'>
          <span className='text-xs text-foreground-subtle'>{copy.editing}</span>
          <ResultEditor value={draft} onChange={setDraft} label={copy.editing} className='h-40' />
          <div className='flex gap-2'>
            <Button
              size='sm'
              onClick={() => {
                onResolve({ choice: 'custom', text: toLines(draft).join('') });
                setEditing(false);
              }}
            >
              {copy.done}
            </Button>
            <Button size='sm' variant='ghost' onClick={() => setEditing(false)}>
              {CONFLICT_COPY.finish.cancel}
            </Button>
          </div>
        </div>
      )}
      <Suggest
        path={path}
        segments={segments}
        conflict={conflict}
        onApply={(text) => onResolve({ choice: 'custom', text })}
      />
      {settled !== null && !editing && (
        <div className='flex flex-col gap-1'>
          <span className='text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
            {copy.preview}
          </span>
          <pre className='overflow-x-auto rounded-[8px] bg-positive/8 px-3 py-2 font-mono text-[12.5px] leading-5 ring-1 ring-positive/25'>
            {settled === '' ? copy.empty : settled.replace(/\r?\n$/, '')}
          </pre>
        </div>
      )}
    </section>
  );
}
