import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { open as openFilePicker } from '@tauri-apps/plugin-dialog';
import { AnimatePresence, motion } from 'motion/react';
import { FaCheck } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { commands, describeError } from '@/lib/ipc';
import { instancesQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { OnboardingStep } from './-components/onboarding-step';

export const Route = createFileRoute('/onboarding/connect')({ component: ConnectStep });

const copy = COPY.onboarding.connect;

function Field({
  label,
  error,
  children
}: {
  label: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className='flex flex-col gap-1.5'>
      <span className='text-[13px] font-medium'>{label}</span>
      {children}
      <AnimatePresence initial={false}>
        {error && (
          <motion.span
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className='overflow-hidden text-xs leading-4 text-negative'
          >
            {error}
          </motion.span>
        )}
      </AnimatePresence>
    </label>
  );
}

/** What the connection learned, shown when it worked. */
export function ConnectedCard({
  name,
  line,
  detail
}: {
  name: string;
  line: string;
  detail: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className='flex items-center gap-3 rounded-xl bg-card p-3.5 ring-1 ring-white/8'
    >
      <span className='grid size-9 place-items-center rounded-full bg-positive/15 text-positive'>
        <FaCheck size={13} />
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block truncate text-[13.5px] font-medium'>{name}</span>
        <span className='block truncate text-xs text-foreground-subtle'>{line}</span>
      </span>
      <span className='text-xs text-foreground-muted'>{detail}</span>
    </motion.div>
  );
}

function ConnectStep() {
  const queryClient = useQueryClient();
  const { data: instances = [] } = useQuery(instancesQuery);
  const gitlab = instances.find((instance) => instance.kind === 'gitlab');
  const [hosted, setHosted] = useState<'self' | 'com'>('self');
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [caPath, setCaPath] = useState('');

  const connect = useMutation({
    mutationFn: () =>
      commands.addGitlabInstance(
        hosted === 'com' ? 'https://gitlab.com' : url,
        token,
        hosted === 'com' ? null : caPath.trim() || null
      ),
    onSuccess: async () => {
      setToken('');
      await queryClient.invalidateQueries({ queryKey: queryKeys.instances });
    }
  });

  // An error shows under the field it belongs to: a bad token under the token, the rest under the address.
  const error = connect.error ? describeError(connect.error) : null;
  const tokenError =
    connect.error && (connect.error as { code?: string }).code === 'unauthorized' ? error : null;
  const urlError = error && !tokenError ? error : null;

  const filled = (hosted === 'com' || url.trim() !== '') && token.trim() !== '';
  const done = Boolean(gitlab) || instances.length > 0;

  const browse = async () => {
    const picked = await openFilePicker({
      multiple: false,
      filters: [{ name: 'PEM', extensions: ['pem', 'crt', 'cer'] }]
    });
    if (typeof picked === 'string') setCaPath(picked);
  };

  return (
    <OnboardingStep
      eyebrow={copy.eyebrow}
      title={copy.title}
      subtitle={copy.subtitle}
      nextTo='/onboarding/github'
      canContinue={done || filled}
      busy={connect.isPending}
      continueLabel={filled && !gitlab ? copy.connect : undefined}
      onContinue={async () => {
        if (gitlab || !filled) return;
        try {
          await connect.mutateAsync();
        } catch {
          return false;
        }
      }}
    >
      {gitlab ? (
        <ConnectedCard
          name={copy.signedInAs(gitlab.name || gitlab.username)}
          line={`@${gitlab.username} · ${gitlab.baseUrl.replace(/^https?:\/\//, '')}`}
          detail={`GitLab ${gitlab.version}`}
        />
      ) : (
        <>
          <div className='inline-flex gap-0.5 self-start rounded-[10px] bg-well p-[3px] ring-1 ring-white/7'>
            {(['self', 'com'] as const).map((value) => (
              <button
                key={value}
                type='button'
                onClick={() => setHosted(value)}
                className={cn(
                  'h-[28px] rounded-[7px] px-3.5 text-[13px] font-medium text-foreground-muted transition-colors hover:text-foreground',
                  hosted === value &&
                    'bg-secondary text-foreground shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]'
                )}
              >
                {copy.hosted[value]}
              </button>
            ))}
          </div>
          {hosted === 'self' && (
            <Field label={copy.url} error={urlError}>
              <Input
                autoFocus
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder='https://gitlab.company.internal'
                className='h-10 font-mono'
              />
            </Field>
          )}
          <Field label={copy.token} error={tokenError ?? (hosted === 'com' ? urlError : null)}>
            <Input
              type='password'
              autoComplete='off'
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder='glpat-…'
              className='h-10 font-mono'
            />
            <span className='text-xs leading-4 text-foreground-subtle'>{copy.tokenHint}</span>
          </Field>
          {hosted === 'self' && (
            <Field label={copy.ca}>
              <div className='flex gap-2'>
                <Input
                  value={caPath}
                  onChange={(event) => setCaPath(event.target.value)}
                  placeholder={copy.caPlaceholder}
                  className='h-10 flex-1 font-mono'
                />
                <Button
                  type='button'
                  variant='secondary'
                  className='h-10'
                  onClick={() => void browse()}
                >
                  {copy.browse}
                </Button>
              </div>
            </Field>
          )}
        </>
      )}
    </OnboardingStep>
  );
}
