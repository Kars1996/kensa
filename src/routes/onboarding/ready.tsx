import { useEffect } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { motion, useReducedMotion } from 'motion/react';
import { FaArrowRight } from 'react-icons/fa';

import { LiquidMetalMark } from '@/components/brand/liquid-metal-mark';
import { Button } from '@/components/ui/button';
import { refreshInbox } from '@/hooks/use-inbox-sync';
import { instancesQuery, localReposQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { isDryRun } from './-components/dry-run';
import { OnboardingFrame, Reveal, useLeave } from './-components/onboarding-step';

export const Route = createFileRoute('/onboarding/ready')({ component: Ready });

const copy = COPY.onboarding.ready;

function ReadyBody() {
  const leave = useLeave();
  const reduced = useReducedMotion();
  const queryClient = useQueryClient();
  const { data: instances = [] } = useQuery(instancesQuery);
  const { data: repos = [] } = useQuery(localReposQuery);

  // Start the first sync now, so the inbox has rows by the time the user gets there.
  useEffect(() => {
    if (instances.length > 0 && !isDryRun()) void refreshInbox(queryClient, true);
  }, [instances.length, queryClient]);

  return (
    <>
      <Reveal>
        <motion.div
          initial={{ scale: reduced ? 1 : 0.7, opacity: 0, rotate: reduced ? 0 : -8 }}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 120, damping: 16, delay: 0.1 }}
        >
          <LiquidMetalMark variant='tile' size={96} />
        </motion.div>
      </Reveal>
      <Reveal>
        <h1 className='mt-7 text-[36px] leading-10 font-semibold tracking-[-0.025em]'>
          {copy.title}
        </h1>
      </Reveal>
      <Reveal>
        <p className='mx-auto mt-3 max-w-[420px] text-[14.5px] leading-6 text-foreground-muted'>
          {copy.body(instances.length, repos.length)}
        </p>
      </Reveal>
      <Reveal className='mt-8'>
        <Button
          size='lg'
          className='h-11 rounded-xl px-6 text-[14px]'
          onClick={() => leave('/inbox', 1)}
        >
          {copy.open}
          <FaArrowRight size={12} />
        </Button>
      </Reveal>
    </>
  );
}

function Ready() {
  return (
    <OnboardingFrame className='mx-auto flex w-full flex-1 flex-col items-center justify-center px-6 text-center'>
      <ReadyBody />
    </OnboardingFrame>
  );
}
