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

import { isDryRun } from './-components/dry-run';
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

function formatExpiry(date: string | null) {
  if (!date) return copy.neverExpires;
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? date
    : copy.expires(
        parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
      );
}

/** What the checks found, one line each, appearing one after another. */
function Checklist({ instanceId, host }: { instanceId: number; host: string }) {
  const { data: report, isPending } = useQuery({
    queryKey: ['connection-report', instanceId],
    queryFn: () => commands.getConnectionReport(instanceId),
    staleTime: 60_000,
    retry: false
  });
  if (isPending) {
    return <p className='px-1 text-xs text-foreground-subtle'>{copy.checking}</p>;
  }
  if (!report) return null;
  const lines = [
    copy.reached(host, Math.round(report.reachableMs ?? 0)),
    copy.tls(report.tls),
    copy.version(report.version, report.edition),
    report.scopes.length > 0
      ? `${copy.scopes(report.scopes.join(', '))} · ${formatExpiry(report.expiresAt)}`
      : null
  ].filter((line): line is string => line !== null);
  return (
    <ul className='flex flex-col gap-2 px-1'>
      {lines.map((line, index) => (
        <motion.li
          key={line}
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.25 + index * 0.18, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className='flex items-center gap-2.5 text-[13px] text-foreground-muted'
        >
          <span className='grid size-4 shrink-0 place-items-center rounded-full bg-positive/15 text-positive'>
            <FaCheck size={8} />
          </span>
          {line}
        </motion.li>
      ))}
    </ul>
  );
}

/** What the connection learned, shown when it worked. */
export function ConnectedCard({
  name,
  line,
  detail,
  instanceId,
  host
}: {
  name: string;
  line: string;
  detail: string;
  instanceId?: number;
  host?: string;
}) {
  return (
    <>
      <ConnectedCardBody name={name} line={line} detail={detail} />
      {instanceId !== undefined && host && <Checklist instanceId={instanceId} host={host} />}
    </>
  );
}

function ConnectedCardBody({ name, line, detail }: { name: string; line: string; detail: string }) {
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
      title={copy.title}
      subtitle={copy.subtitle}
      nextTo='/onboarding/github'
      canContinue={done || filled || isDryRun()}
      busy={connect.isPending}
      continueLabel={filled && !gitlab ? copy.connect : undefined}
      onContinue={async () => {
        if (gitlab || !filled || isDryRun()) return;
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
          instanceId={gitlab.id}
          host={gitlab.baseUrl.replace(/^https?:\/\//, '')}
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
                    'bg-secondary text-foreground shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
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
