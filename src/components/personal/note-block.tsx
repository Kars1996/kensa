import { useEffect, useRef, useState } from 'react';

import { FaRegTrashAlt } from 'react-icons/fa';

import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Private } from '@/components/global/private';
import { Textarea } from '@/components/ui/textarea';
import { useSetting } from '@/hooks/use-setting';
import type { PersonalItem } from '@/lib/bindings.gen';
import type { Scope, ScopeKind } from '@/lib/personal-model';
import { usePersonalActions } from '@/lib/personal-queries';
import { cn } from '@/lib/utils';

import { PERSONAL_COPY } from '@/constants';

import { ScopeChip } from './chips';

const copy = PERSONAL_COPY.card;
const SAVE_DELAY_MS = 700;

type Status = 'idle' | 'saving' | 'saved' | 'error';

/** Personal notes keep text only. A file dropped on the editor would go to a host, so it is refused. */
const refuseFiles = () => Promise.reject(new Error(PERSONAL_COPY.card.noFiles));

/**
 * One note. It saves itself a moment after you stop typing, and once more when you leave it. The
 * "Saved" word sits in a slot of fixed width, so nothing moves when it appears.
 */
export function NoteBlock({
  item,
  showScope,
  autoFocus
}: {
  item: PersonalItem;
  showScope: boolean;
  autoFocus?: boolean;
}) {
  const { update, remove } = usePersonalActions();
  const [format] = useSetting('personalFormat');
  const [confirmDelete] = useSetting('personalConfirmDelete');
  const [value, setValue] = useState(item.body);
  const [status, setStatus] = useState<Status>('idle');
  const [asking, setAsking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dirty = useRef(false);
  const latest = useRef(item.body);
  const root = useRef<HTMLDivElement>(null);

  const save = () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    setStatus('saving');
    update.mutate(
      { id: item.id, patch: { body: latest.current } },
      { onSuccess: () => setStatus('saved'), onError: () => setStatus('error') }
    );
  };
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  // Leaving the page with text still waiting saves it now.
  useEffect(() => () => saveRef.current(), []);
  useEffect(() => {
    if (status !== 'saved') return;
    const hide = setTimeout(() => setStatus('idle'), 1800);
    return () => clearTimeout(hide);
  }, [status]);

  // A note just added takes the cursor, once its editor is in the page.
  useEffect(() => {
    if (!autoFocus) return;
    const frame = requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>('[contenteditable=true], textarea')?.focus()
    );
    return () => cancelAnimationFrame(frame);
  }, [autoFocus]);

  const change = (next: string) => {
    latest.current = next;
    dirty.current = true;
    setValue(next);
    setStatus('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY_MS);
  };
  // Leaving an empty note takes it away, so blank notes do not pile up.
  const leave = (event: React.FocusEvent) => {
    if (root.current?.contains(event.relatedTarget as Node | null)) return;
    save();
    if (latest.current.trim() === '') remove.mutate(item.id);
  };
  const scope: Scope = { kind: item.scopeKind as ScopeKind, key: item.scopeKey };

  return (
    <div
      ref={root}
      onBlur={leave}
      className='group/note flex flex-col gap-1 rounded-[10px] bg-surface-1/60 px-2.5 py-2 ring-1 ring-line-subtle transition-shadow focus-within:ring-line-strong'
    >
      <div className='flex h-5 items-center gap-2'>
        {showScope && <ScopeChip scope={scope} label={item.scopeLabel} />}
        <span className='flex-1' />
        {/* A fixed width, so the word coming and going does not move anything. */}
        <span
          role='status'
          aria-live='polite'
          className={cn(
            'w-14 text-right text-[11px] transition-opacity duration-200',
            status === 'error' ? 'text-negative' : 'text-foreground-subtle',
            status === 'idle' && 'opacity-0'
          )}
        >
          {status === 'saving' ? copy.saving : status === 'error' ? copy.saveFailed : copy.saved}
        </span>
        {asking ? (
          <span className='flex items-center gap-1 text-[11px]'>
            <button
              type='button'
              autoFocus
              onClick={() => remove.mutate(item.id)}
              className='h-5 rounded-md bg-negative/15 px-1.5 text-negative outline-none hover:bg-negative/25 focus-visible:ring-2 focus-visible:ring-negative/50'
            >
              {copy.confirmYes}
            </button>
            <button
              type='button'
              onClick={() => setAsking(false)}
              className='h-5 rounded-md px-1.5 text-foreground-muted outline-none hover:bg-surface-2'
            >
              {copy.confirmNo}
            </button>
          </span>
        ) : (
          <button
            type='button'
            aria-label={copy.deleteNote}
            data-tip={copy.deleteNote}
            onClick={() => (confirmDelete ? setAsking(true) : remove.mutate(item.id))}
            className='grid size-5 place-items-center rounded-md text-foreground-subtle opacity-0 transition-opacity outline-none group-hover/note:opacity-100 group-focus-within/note:opacity-100 hover:text-negative focus-visible:ring-2 focus-visible:ring-ring/60'
          >
            <FaRegTrashAlt size={10} />
          </button>
        )}
      </div>
      <Private kind='body' block>
        {format === 'markdown' ? (
          <MarkdownEditor
            variant='bare'
            value={value}
            onChange={change}
            instanceId={0}
            projectId={0}
            projectPath=''
            upload={refuseFiles}
            placeholder={copy.notePlaceholder}
            onEscape={() => (document.activeElement as HTMLElement | null)?.blur()}
          />
        ) : (
          <Textarea
            value={value}
            aria-label={copy.plainNote}
            placeholder={copy.notePlaceholder}
            onChange={(event) => change(event.target.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape') event.currentTarget.blur();
            }}
            className='min-h-12 resize-none border-0 bg-transparent px-0 py-0 text-[13px] leading-5 shadow-none focus-visible:ring-0 dark:bg-transparent'
          />
        )}
      </Private>
    </div>
  );
}
