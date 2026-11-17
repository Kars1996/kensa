import { useState } from 'react';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { open as openFilePicker } from '@tauri-apps/plugin-dialog';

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

function Field({
  label,
  hint,
  children
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className='flex flex-col gap-1.5'>
      <span className='text-[13px] font-medium'>{label}</span>
      {children}
      {hint && <span className='text-xs leading-4 text-foreground-subtle'>{hint}</span>}
    </label>
  );
}

/** Connect a self-managed GitLab with a personal access token. */
export function AddGitlabDialog({ open, onOpenChange }: Props) {
  const copy = COPY.settings.connections.add;
  const queryClient = useQueryClient();
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [caPath, setCaPath] = useState('');

  const connect = useMutation({
    mutationFn: () => commands.addGitlabInstance(url, token, caPath.trim() || null),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.instances });
      setUrl('');
      setToken('');
      setCaPath('');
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

  const browse = async () => {
    const picked = await openFilePicker({
      multiple: false,
      filters: [{ name: 'PEM', extensions: ['pem', 'crt', 'cer'] }]
    });
    if (typeof picked === 'string') setCaPath(picked);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent showCloseButton={false} className='sm:max-w-md'>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (url.trim() && token.trim()) connect.mutate();
          }}
          className='flex flex-col gap-4'
        >
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>{copy.keychain}</DialogDescription>
          </DialogHeader>
          <Field label={copy.url}>
            <Input
              autoFocus
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder={copy.urlPlaceholder}
              className='font-mono'
            />
          </Field>
          <Field label={copy.token} hint={copy.tokenHint}>
            <Input
              type='password'
              autoComplete='off'
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder={copy.tokenPlaceholder}
              className='font-mono'
            />
          </Field>
          <Field label={copy.ca} hint={copy.caHint}>
            <div className='flex gap-2'>
              <Input
                value={caPath}
                onChange={(event) => setCaPath(event.target.value)}
                placeholder={copy.caPlaceholder}
                className='flex-1 font-mono'
              />
              <Button type='button' variant='secondary' onClick={() => void browse()}>
                {copy.browse}
              </Button>
            </div>
          </Field>
          {connect.error && (
            <p className='rounded-lg bg-negative/10 px-3 py-2 text-[13px] leading-5 text-negative'>
              {describeError(connect.error)}
            </p>
          )}
          <DialogFooter>
            <Button type='button' variant='ghost' onClick={() => close(false)}>
              {COPY.settings.connections.cancel}
            </Button>
            <Button type='submit' disabled={!url.trim() || !token.trim() || connect.isPending}>
              {connect.isPending ? copy.connecting : copy.connect}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
