import { createFileRoute } from '@tanstack/react-router';
import { motion, useReducedMotion } from 'motion/react';
import { FaArrowRight } from 'react-icons/fa';

import { LiquidMetalMark } from '@/components/brand/liquid-metal-mark';
import { Button } from '@/components/ui/button';

import { COPY } from '@/constants';

import { OnboardingFrame, Reveal, useLeave } from './-components/onboarding-step';

export const Route = createFileRoute('/onboarding/')({ component: Welcome });

function WelcomeBody() {
  const leave = useLeave();
  const reduced = useReducedMotion();
  const copy = COPY.onboarding.welcome;
  return (
    <>
      <Reveal>
        <motion.div
          initial={{ scale: reduced ? 1 : 0.86, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.1 }}
          className='drop-shadow-[0_18px_22px_rgba(0,0,0,0.35)]'
        >
          <LiquidMetalMark variant='tile' size={116} />
        </motion.div>
      </Reveal>
      <Reveal>
        <h1 className='mt-8 text-[46px] leading-[52px] font-semibold tracking-[-0.03em]'>
          {copy.title}
        </h1>
      </Reveal>
      <Reveal>
        <p className='mx-auto mt-3 max-w-[440px] text-[15px] leading-6 text-foreground-muted'>
          {copy.body}
        </p>
      </Reveal>
      <Reveal className='mt-9'>
        <Button
          size='lg'
          className='h-11 rounded-xl px-6 text-[14px]'
          onClick={() => leave('/onboarding/connect', 1)}
        >
          {copy.start}
          <FaArrowRight size={12} />
        </Button>
      </Reveal>
    </>
  );
}

/** The first frame: the liquid metal mark over a field of slowly moving code. */
function Welcome() {
  return (
    <OnboardingFrame className='mx-auto flex w-full flex-1 flex-col items-center justify-center px-6 text-center'>
      <WelcomeBody />
    </OnboardingFrame>
  );
}
