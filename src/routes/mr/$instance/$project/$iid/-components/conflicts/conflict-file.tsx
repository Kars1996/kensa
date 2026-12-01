import { useMemo, useRef, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useHotkeys } from 'react-hotkeys-hook';
import { FaCheck } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import type { ConflictFileInfo, ConflictFileContent, Side } from '@/lib/bindings.gen';
import {
  composeResult,
  conflictsOf,
  markerCount,
  unresolvedCount,
  type Resolution,
  type Resolutions
} from '@/lib/conflicts';
import { commands, describeError } from '@/lib/ipc';

import { CONFLICT_COPY } from '@/constants';

import { ConflictHunk } from './conflict-hunk';
import { ResultEditor } from './result-editor';

const copy = CONFLICT_COPY;

type Props = {
  session: string;
  file: ConflictFileInfo;
  busy: boolean;
  onSave: (text: string, crlf: boolean) => void;
  onChoose: (side: Side) => void;
  onReopen: () => void;
};

/** A file that is settled as a whole: deleted on one side, binary, too big or renamed. */
function WholeFile({
  file,
  content,
  busy,
  onChoose
}: {
  file: ConflictFileInfo;
  content: ConflictFileContent;
  busy: boolean;
  onChoose: (side: Side) => void;
}) {
  const whole = copy.whole;
  const text = content.source ?? content.target ?? content.merged;
  let hint: string = whole.rename;
  let buttons: Array<{ label: string; side: Side; primary?: boolean }> = [
    { label: whole.useSource, side: 'source' },
    { label: whole.useTarget, side: 'target' }
  ];
  if (file.binary) hint = whole.binary;
  else if (file.tooLarge) hint = whole.tooLarge;
  else if (file.kind === 'deletedBySource') {
    hint = whole.deletedBySource;
    buttons = [
      { label: whole.keepTarget, side: 'target' },
      { label: whole.deleteFile, side: 'source' }
    ];
  } else if (file.kind === 'deletedByTarget') {
    hint = whole.deletedByTarget;
    buttons = [
      { label: whole.keepSource, side: 'source' },
      { label: whole.deleteFile, side: 'target' }
    ];
  } else if (file.kind === 'bothDeleted') {
    hint = whole.bothDeleted;
    buttons = [{ label: whole.deleteFile, side: 'source' }];
  }
  return (
    <div className='flex min-h-0 flex-1 flex-col gap-3'>
      <p className='text-[13.5px] leading-5 text-foreground-muted'>{hint}</p>
      <div className='flex flex-wrap gap-2'>
        {buttons.map((button) => (
          <Button
            key={button.label}
            variant='secondary'
            size='sm'
            disabled={busy}
            onClick={() => onChoose(button.side)}
          >
            {button.label}
          </Button>
        ))}
      </div>
      {!file.binary && !file.tooLarge && text && (
        <div className='flex min-h-0 flex-1 flex-col gap-1'>
          <span className='text-xs text-foreground-subtle'>{whole.surviving}</span>
          <ResultEditor value={text} readOnly label={whole.surviving} className='min-h-0 flex-1' />
        </div>
      )}
    </div>
  );
}

/** The editor of one file: its conflicts one by one, and the result below as text. */
export function ConflictFile({ session, file, busy, onSave, onChoose, onReopen }: Props) {
  const { data: content, error } = useQuery({
    queryKey: ['conflict-file', session, file.path, file.resolved],
    queryFn: () => commands.getConflictFile(session, file.path),
    staleTime: Infinity,
    gcTime: 0
  });
  const [resolutions, setResolutions] = useState<Resolutions>({});
  // Text the user typed in the result box. Until then the result follows the buttons.
  const [manual, setManual] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const segments = useMemo(() => content?.segments ?? [], [content]);
  const conflicts = useMemo(() => conflictsOf(segments), [segments]);
  const result = manual ?? composeResult(segments, resolutions);
  const open = manual !== null ? markerCount(manual) : unresolvedCount(segments, resolutions);

  const resolve = (id: number, resolution: Resolution | null) => {
    setManual(null);
    setResolutions((current) => {
      const next = { ...current };
      if (resolution) next[id] = resolution;
      else delete next[id];
      return next;
    });
  };
  const jump = (to: number) => {
    if (conflicts.length === 0) return;
    const index = (to + conflicts.length) % conflicts.length;
    setActive(index);
    list.current
      ?.querySelector(`[data-conflict="${conflicts[index]?.id}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  };
  const accept = (choice: 'source' | 'target' | 'both') => {
    const target = conflicts[active];
    if (target) resolve(target.id, { choice });
  };
  const live = Boolean(content && !file.resolved && !showResult);
  useHotkeys('j', () => jump(active + 1), { enabled: live }, [active, conflicts]);
  useHotkeys('k', () => jump(active - 1), { enabled: live }, [active, conflicts]);
  useHotkeys('1', () => accept('source'), { enabled: live }, [active, conflicts]);
  useHotkeys('2', () => accept('target'), { enabled: live }, [active, conflicts]);
  useHotkeys('3', () => accept('both'), { enabled: live }, [active, conflicts]);
  const canSave = Boolean(content) && !file.resolved && open === 0 && !busy;
  useHotkeys(
    'mod+enter',
    () => content && canSave && onSave(result, content.crlf),
    { enabled: canSave, enableOnFormTags: true },
    [canSave, result, content]
  );

  if (error) return <p className='text-[13px] text-negative'>{describeError(error)}</p>;
  if (!content)
    return <p className='text-[13px] text-foreground-subtle'>{CONFLICT_COPY.setup.preparing}</p>;

  if (file.resolved) {
    return (
      <div className='flex min-h-0 flex-1 flex-col gap-3'>
        <div className='flex items-center gap-3'>
          <span className='chip inline-flex items-center gap-1 text-positive'>
            <FaCheck size={9} />
            {copy.result.saved}
          </span>
          <Button variant='ghost' size='sm' disabled={busy} onClick={onReopen}>
            {copy.result.reopen}
          </Button>
        </div>
        {!content.binary && !content.tooLarge && (
          <ResultEditor
            value={content.merged}
            readOnly
            label={copy.result.title}
            className='min-h-0 flex-1'
          />
        )}
      </div>
    );
  }

  if (content.binary || content.tooLarge || conflicts.length === 0) {
    return <WholeFile file={file} content={content} busy={busy} onChoose={onChoose} />;
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-3'>
      <div className='flex flex-wrap items-center gap-3'>
        <Button variant='ghost' size='sm' onClick={() => setShowResult((value) => !value)}>
          {showResult ? copy.result.hideResult : copy.result.showResult}
        </Button>
        {manual !== null && (
          <>
            <span className='text-xs text-foreground-subtle'>{copy.result.edited}</span>
            <Button variant='ghost' size='sm' onClick={() => setManual(null)}>
              {copy.result.reset}
            </Button>
          </>
        )}
        <span className='flex-1' />
        {open > 0 && <span className='text-xs text-warning'>{copy.result.markers(open)}</span>}
        <Button
          size='sm'
          disabled={!canSave}
          onClick={() => onSave(result, content.crlf)}
          data-tip={open > 0 ? copy.result.stillMarkers : undefined}
        >
          {busy ? copy.result.saving : copy.result.markResolved}
        </Button>
      </div>
      {showResult ? (
        <ResultEditor
          value={result}
          onChange={setManual}
          label={copy.result.title}
          className='min-h-0 flex-1'
        />
      ) : (
        <div ref={list} className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1'>
          {conflicts.map((conflict, index) => (
            <ConflictHunk
              key={conflict.id}
              conflict={conflict}
              index={index + 1}
              total={conflicts.length}
              path={file.path}
              segments={segments}
              resolution={resolutions[conflict.id]}
              active={index === active}
              onActivate={() => setActive(index)}
              onResolve={(resolution) => resolve(conflict.id, resolution)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
