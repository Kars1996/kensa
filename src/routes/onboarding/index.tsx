import { useState, type ReactNode } from 'react';

import { createFileRoute } from '@tanstack/react-router';
import { motion, useReducedMotion } from 'motion/react';
import { FaArrowRight } from 'react-icons/fa';

import { LiquidMetalMark } from '@/components/brand/liquid-metal-mark';
import { Button } from '@/components/ui/button';

import { COPY } from '@/constants';

import { useIntroPlaying } from './-components/intro-state';
import { OnboardingFrame, Reveal, useLeave } from './-components/onboarding-step';

export const Route = createFileRoute('/onboarding/')({ component: Welcome });

/**
 * One block of the welcome screen. While the intro plays, the intro drives its opacity and
 * position through `data-intro-in`, so it is a plain element. Otherwise it rises in as usual.
 */
function Block({
  plain,
  driven = true,
  children,
  className
}: {
  plain: boolean;
  /** `false` for the mark block, which the intro moves by other means. */
  driven?: boolean;
  children: ReactNode;
  className?: string;
}) {
  if (!plain) return <Reveal className={className}>{children}</Reveal>;
  if (!driven) return <div className={className}>{children}</div>;
  return (
    <div data-intro-in className={className} style={{ opacity: 0 }}>
      {children}
    </div>
  );
}

function WelcomeBody() {
  const leave = useLeave();
  const reduced = useReducedMotion();
  const copy = COPY.onboarding.welcome;
  // Latched at mount: a screen that began with the intro stays plain, so nothing restarts.
  const playing = useIntroPlaying();
  const [plain] = useState(playing);
  return (
    <>
      <Block plain={plain} driven={false}>
        <motion.div
          initial={plain ? false : { scale: reduced ? 1 : 0.86, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.1 }}
          className='drop-shadow-[0_18px_22px_rgba(0,0,0,0.35)]'
        >
          {/* The slot the intro's mark glides into. The real mark fades in as it lands. */}
          <div
            data-intro-slot
            data-intro-mark
            className='size-[116px]'
            style={plain && playing ? { opacity: 0 } : undefined}
          >
            <LiquidMetalMark variant='tile' size={116} />
          </div>
        </motion.div>
      </Block>
      <Block plain={plain}>
        <h1 className='mt-8 text-[46px] leading-[52px] font-semibold tracking-[-0.03em]'>
          {copy.title}
        </h1>
      </Block>
      <Block plain={plain}>
        <p className='mx-auto mt-3 max-w-[440px] text-[15px] leading-6 text-foreground-muted'>
          {copy.body}
        </p>
      </Block>
      <Block plain={plain} className='mt-9'>
        <Button
          size='lg'
          className='h-11 rounded-xl px-6 text-[14px]'
          onClick={() => leave('/onboarding/connect', 1)}
          autoFocus={!playing}
        >
          {copy.start}
          <FaArrowRight size={12} />
        </Button>
      </Block>
    </>
  );
}

/** The first frame: the intro, then the liquid metal mark over a field of slowly moving code. */
function Welcome() {
  return (
    <OnboardingFrame className='mx-auto flex w-full flex-1 flex-col items-center justify-center px-6 text-center'>
      <WelcomeBody />
    </OnboardingFrame>
  );
}
