import { useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { commands, describeError } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

/** Ask for a pull request by its web address or number, then open it. */
export function OpenPullDialog({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = COPY.commandMenu.openPull;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showError } = useShellActions();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const found = await commands.openPullRequest(text);
      // The request may not be in a list yet, so its page reads it from the host.
      await queryClient.invalidateQueries({ queryKey: queryKeys.inbox });
      onOpenChange(false);
      setText('');
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(found.instanceId),
          project: String(found.projectId),
          iid: String(found.iid)
        }
      });
    } catch (error) {
      showError(copy.failed, describeError(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
        </DialogHeader>
        <p className='text-[13px] text-foreground-muted'>{copy.hint}</p>
        <Input
          autoFocus
          value={text}
          placeholder={copy.placeholder}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void submit();
          }}
        />
        <DialogFooter>
          <Button variant='ghost' onClick={() => onOpenChange(false)}>
            {COPY.mr.cancel}
          </Button>
          <Button disabled={busy || !text.trim()} onClick={() => void submit()}>
            {busy ? copy.opening : copy.open}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
