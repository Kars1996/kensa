import { useState } from 'react';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { commands, describeError } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';

import { COPY } from '@/constants';

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

const copy = COPY.settings.connections.addGithubDialog;

/** Connect github.com with a personal access token. */
export function AddGithubDialog({ open, onOpenChange }: Props) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState('');
  const connect = useMutation({
    mutationFn: () => commands.addGithubInstance(token),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.instances });
      setToken('');
      onOpenChange(false);
    }
  });

  const close = (next: boolean) => {
    if (!next) {
      connect.reset();
      // The token must not stay in memory after the dialog closes.
      setToken('');
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent showCloseButton={false} className='sm:max-w-md'>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (token.trim()) connect.mutate();
          }}
          className='flex flex-col gap-4'
        >
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>{copy.body}</DialogDescription>
          </DialogHeader>
          <label className='flex flex-col gap-1.5'>
            <span className='text-[13px] font-medium'>{copy.token}</span>
            <Input
              autoFocus
              type='password'
              autoComplete='off'
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder='github_pat_…'
              className='font-mono'
            />
            <span className='text-xs leading-4 text-foreground-subtle'>{copy.tokenHint}</span>
          </label>
          {connect.error && (
            <p className='rounded-lg bg-negative/10 px-3 py-2 text-[13px] leading-5 text-negative'>
              {describeError(connect.error)}
            </p>
          )}
          <DialogFooter>
            <Button type='button' variant='ghost' onClick={() => close(false)}>
              {COPY.settings.connections.cancel}
            </Button>
            <Button type='submit' disabled={!token.trim() || connect.isPending}>
              {connect.isPending
                ? COPY.settings.connections.add.connecting
                : COPY.settings.connections.add.connect}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
