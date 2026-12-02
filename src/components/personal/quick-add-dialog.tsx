import { useState } from 'react';

import { toast } from '@/components/global/toaster';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { closeQuickAdd, usePlace, useQuickAdd } from '@/hooks/use-personal-place';
import { describeError } from '@/lib/ipc';

import { PERSONAL_COPY } from '@/constants';

import { ScopePicker } from './scope-picker';
import { useAddItem } from './use-add-item';

const copy = PERSONAL_COPY.quickAdd;

function QuickAddForm({ kind }: { kind: 'todo' | 'note' }) {
  const place = usePlace();
  const { target, setTarget, add, pending } = useAddItem({
    refs: place?.refs ?? [],
    label: place?.label ?? '',
    repoId: place?.repoId
  });
  const [text, setText] = useState('');
  const submit = async () => {
    const body = text.trim();
    if (!body || pending) return;
    try {
      await add(kind, body);
      closeQuickAdd();
      toast(copy.saved);
    } catch (error) {
      toast(describeError(error), { tone: 'error' });
    }
  };
  const common = {
    autoFocus: true,
    value: text,
    onChange: (event: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) =>
      setText(event.target.value),
    placeholder: kind === 'todo' ? copy.todoPlaceholder : copy.notePlaceholder,
    className:
      'w-full rounded-lg bg-surface-1 px-3 py-2 text-[13px] ring-1 ring-line outline-none placeholder:text-foreground-subtle focus-visible:ring-ring/60'
  };
  return (
    <>
      {kind === 'todo' ? (
        <input
          {...common}
          aria-label={copy.todoTitle}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) void submit();
          }}
        />
      ) : (
        <textarea
          {...common}
          rows={5}
          aria-label={copy.noteTitle}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void submit();
          }}
          className={`${common.className} resize-none`}
        />
      )}
      <DialogFooter className='items-center sm:justify-between'>
        <ScopePicker target={target} refs={place?.refs ?? []} onPick={setTarget} />
        <div className='flex gap-2'>
          <Button variant='ghost' onClick={closeQuickAdd}>
            {copy.cancel}
          </Button>
          <Button disabled={!text.trim() || pending} onClick={() => void submit()}>
            {copy.submit}
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}

/**
 * Adds a todo or a note from anywhere: the T key or the command menu. It keeps the item on the
 * place the user is on, and the place can be changed before saving.
 */
export function QuickAddDialog() {
  const { open, kind } = useQuickAdd();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeQuickAdd()}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{kind === 'todo' ? copy.todoTitle : copy.noteTitle}</DialogTitle>
        </DialogHeader>
        {open && <QuickAddForm key={kind} kind={kind} />}
      </DialogContent>
    </Dialog>
  );
}
