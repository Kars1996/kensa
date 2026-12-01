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

const copy = COPY.settings.connections.addAzureDialog;

/** Connect an Azure DevOps organisation with a personal access token. */
export function AddAzureDialog({ open, onOpenChange }: Props) {
  const queryClient = useQueryClient();
  const [organisation, setOrganisation] = useState('');
  const [token, setToken] = useState('');
  const connect = useMutation({
    mutationFn: () => commands.addAzureInstance(organisation, token),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.instances });
      setOrganisation('');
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
  const ready = organisation.trim() !== '' && token.trim() !== '';

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent showCloseButton={false} className='sm:max-w-md'>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) connect.mutate();
          }}
          className='flex flex-col gap-4'
        >
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>{copy.body}</DialogDescription>
          </DialogHeader>
          <label className='flex flex-col gap-1.5'>
            <span className='text-[13px] font-medium'>{copy.organisation}</span>
            <Input
              autoFocus
              autoComplete='off'
              value={organisation}
              onChange={(event) => setOrganisation(event.target.value)}
              placeholder='contoso'
              className='font-mono'
            />
            <span className='text-xs leading-4 text-foreground-subtle'>
              {copy.organisationHint}
            </span>
          </label>
          <label className='flex flex-col gap-1.5'>
            <span className='text-[13px] font-medium'>{copy.token}</span>
            <Input
              type='password'
              autoComplete='off'
              value={token}
              onChange={(event) => setToken(event.target.value)}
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
            <Button type='submit' disabled={!ready || connect.isPending}>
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
