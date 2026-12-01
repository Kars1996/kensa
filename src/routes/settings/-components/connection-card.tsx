import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Private } from '@/components/global/private';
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
import { commands, describeError, type Instance } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';

import { COPY } from '@/constants';

const copy = COPY.settings.connections;

function useInstanceActions(instance: Instance) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.instances });
  return {
    check: useMutation({
      mutationFn: () => commands.checkInstance(instance.id),
      onSettled: refresh
    }),
    replaceToken: useMutation({
      mutationFn: (token: string) => commands.replaceInstanceToken(instance.id, token),
      onSuccess: refresh
    }),
    polling: useMutation({
      mutationFn: (value: { focused: number; background: number }) =>
        commands.setInstancePolling(instance.id, value.focused, value.background),
      onSuccess: refresh
    }),
    remove: useMutation({
      mutationFn: () => commands.removeInstance(instance.id),
      onSuccess: refresh
    })
  };
}

function ReplaceTokenDialog({
  open,
  onOpenChange,
  action
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  action: ReturnType<typeof useInstanceActions>['replaceToken'];
}) {
  const [token, setToken] = useState('');
  const close = (next: boolean) => {
    if (!next) {
      setToken('');
      action.reset();
    }
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent showCloseButton={false} className='sm:max-w-md'>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (token.trim()) action.mutate(token, { onSuccess: () => close(false) });
          }}
          className='flex flex-col gap-4'
        >
          <DialogHeader>
            <DialogTitle>{copy.token.title}</DialogTitle>
            <DialogDescription>{copy.token.description}</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            type='password'
            autoComplete='off'
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder={copy.add.tokenPlaceholder}
            className='font-mono'
          />
          {action.error && (
            <p className='rounded-lg bg-negative/10 px-3 py-2 text-[13px] text-negative'>
              {describeError(action.error)}
            </p>
          )}
          <DialogFooter>
            <Button type='button' variant='ghost' onClick={() => close(false)}>
              {copy.cancel}
            </Button>
            <Button type='submit' disabled={!token.trim() || action.isPending}>
              {copy.token.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PollingField({
  label,
  value,
  onCommit
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  return (
    <label className='flex flex-col gap-1 text-xs text-foreground-subtle'>
      {label}
      <Input
        inputMode='numeric'
        value={draft}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
        onBlur={() => {
          const next = Number(draft);
          if (next > 0 && next !== value) onCommit(next);
        }}
        className='h-8 w-28 bg-inset font-mono text-[13px]'
      />
    </label>
  );
}

/** One connected host: who you are on it, its version, and what you can change. */
export function ConnectionCard({ instance }: { instance: Instance }) {
  const actions = useInstanceActions(instance);
  const [replacing, setReplacing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const checkError = actions.check.error ? describeError(actions.check.error) : null;
  const host = instance.baseUrl.replace(/^https?:\/\//, '');
  const { data: daysLeft = null } = useQuery({
    queryKey: ['token-expiry', instance.id],
    queryFn: () => commands.getTokenExpiry(instance.id),
    // Turned into days left here, so the render itself does not read the clock.
    select: (expiry) => (expiry ? Math.ceil((Date.parse(expiry) - Date.now()) / 86_400_000) : null),
    staleTime: 60 * 60 * 1000
  });
  return (
    <article className='flex flex-col gap-4 rounded-xl bg-well p-4 ring-1 ring-line'>
      <header className='flex items-start gap-3'>
        <span className='mt-1.5 size-2 shrink-0 rounded-full bg-positive' aria-hidden />
        <div className='min-w-0 flex-1'>
          <h2 className='truncate text-[14px] font-medium'>
            <Private kind='path'>{host}</Private>
          </h2>
          <p className='mt-0.5 text-xs text-foreground-subtle'>
            {copy.connected} · {copy.selfManaged(instance.version)} ·{' '}
            <Private kind='name'>@{instance.username}</Private>
          </p>
          {daysLeft !== null && (
            <p
              className={
                daysLeft <= 14 ? 'mt-1 text-xs text-warning' : 'mt-1 text-xs text-foreground-subtle'
              }
            >
              <Private kind='secret'>{copy.expires(daysLeft)}</Private>
            </p>
          )}
          {checkError && <p className='mt-2 text-xs text-negative'>{checkError}</p>}
          {actions.check.isSuccess && !checkError && (
            <p className='mt-2 text-xs text-positive'>{copy.checkedOk(instance.version)}</p>
          )}
        </div>
        <Button
          variant='secondary'
          size='sm'
          disabled={actions.check.isPending}
          onClick={() => actions.check.mutate()}
        >
          {actions.check.isPending ? copy.checking : copy.recheck}
        </Button>
        <Button variant='secondary' size='sm' onClick={() => setReplacing(true)}>
          {copy.replaceToken}
        </Button>
        <Button variant='ghost' size='sm' onClick={() => setRemoving(true)}>
          {copy.remove}
        </Button>
      </header>
      <div className='flex items-end gap-4 border-t border-line-subtle pt-3'>
        <span className='pb-2 text-[13px] font-medium'>{copy.polling}</span>
        <span className='flex-1' />
        <PollingField
          label={copy.pollingFocused}
          value={instance.pollFocusedSecs}
          onCommit={(focused) =>
            actions.polling.mutate({ focused, background: instance.pollBackgroundSecs })
          }
        />
        <PollingField
          label={copy.pollingBackground}
          value={instance.pollBackgroundSecs}
          onCommit={(background) =>
            actions.polling.mutate({ focused: instance.pollFocusedSecs, background })
          }
        />
      </div>
      <ReplaceTokenDialog
        open={replacing}
        onOpenChange={setReplacing}
        action={actions.replaceToken}
      />
      <Dialog open={removing} onOpenChange={setRemoving}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{copy.removeTitle}</DialogTitle>
            <DialogDescription>{copy.removeBody(host)}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setRemoving(false)}>
              {copy.cancel}
            </Button>
            <Button
              variant='destructive'
              onClick={() =>
                actions.remove.mutate(undefined, { onSuccess: () => setRemoving(false) })
              }
            >
              {copy.removeConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  );
}
