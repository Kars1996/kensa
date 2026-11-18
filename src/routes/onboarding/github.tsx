import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { AnimatePresence, motion } from 'motion/react';

import { Input } from '@/components/ui/input';
import { commands, describeError } from '@/lib/ipc';
import { instancesQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';

import { COPY } from '@/constants';

import { isDryRun } from './-components/dry-run';
import { OnboardingStep } from './-components/onboarding-step';
import { ConnectedCard } from './connect';

export const Route = createFileRoute('/onboarding/github')({ component: GithubStep });

const copy = COPY.onboarding.github;

function GithubStep() {
  const queryClient = useQueryClient();
  const { data: instances = [] } = useQuery(instancesQuery);
  const github = instances.find((instance) => instance.kind === 'github');
  const [token, setToken] = useState('');
  const connect = useMutation({
    mutationFn: () => commands.addGithubInstance(token),
    onSuccess: async () => {
      setToken('');
      await queryClient.invalidateQueries({ queryKey: queryKeys.instances });
    }
  });
  const filled = token.trim() !== '';

  return (
    <OnboardingStep
      title={copy.title}
      subtitle={copy.subtitle}
      backTo='/onboarding/connect'
      nextTo='/onboarding/repos'
      skipLabel={github || filled ? undefined : copy.skip}
      canContinue
      busy={connect.isPending}
      continueLabel={filled && !github ? copy.connect : undefined}
      onContinue={async () => {
        if (github || !filled || isDryRun()) return;
        try {
          await connect.mutateAsync();
        } catch {
          return false;
        }
      }}
    >
      {github ? (
        <ConnectedCard
          name={copy.signedInAs(github.name || github.username)}
          line={`@${github.username} · github.com`}
          detail='GitHub'
          instanceId={github.id}
          host='github.com'
        />
      ) : (
        <label className='flex flex-col gap-1.5'>
          <span className='text-[13px] font-medium'>{copy.token}</span>
          <Input
            autoFocus
            type='password'
            autoComplete='off'
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder='github_pat_…'
            className='h-10 font-mono'
          />
          <span className='text-xs leading-4 text-foreground-subtle'>{copy.tokenHint}</span>
          <AnimatePresence initial={false}>
            {connect.error && (
              <motion.span
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className='overflow-hidden text-xs leading-4 text-negative'
              >
                {describeError(connect.error)}
              </motion.span>
            )}
          </AnimatePresence>
        </label>
      )}
    </OnboardingStep>
  );
}
