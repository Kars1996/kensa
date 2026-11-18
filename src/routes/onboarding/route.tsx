import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router';
import { motion } from 'motion/react';

import { AsciiField } from '@/components/brand/ascii-field';

export const Route = createFileRoute('/onboarding')({ component: OnboardingLayout });

const STEPS = ['connect', 'github', 'repos', 'preferences', 'flags'] as const;

/** Five segments. Finished ones are solid, the current one carries the brand gradient. */
function Progress({ current }: { current: number }) {
  return (
    <div className='absolute top-5 left-1/2 z-10 flex w-[320px] -translate-x-1/2 gap-1.5'>
      {STEPS.map((step, index) => (
        <span key={step} className='h-[3px] flex-1 overflow-hidden rounded-full bg-white/10'>
          <motion.span
            className='block h-full origin-left rounded-full'
            style={{
              background: index === current ? 'var(--gradient-brand)' : 'var(--foreground)'
            }}
            initial={false}
            animate={{ scaleX: index <= current ? 1 : 0, opacity: index < current ? 0.55 : 1 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          />
        </span>
      ))}
    </div>
  );
}

/** The window of first run: a wave field behind, a progress bar on top, one screen at a time. */
function OnboardingLayout() {
  const { pathname } = useLocation();
  const step = STEPS.findIndex((name) => pathname === `/onboarding/${name}`);
  const welcome = pathname === '/onboarding' || pathname === '/onboarding/';
  return (
    <div className='relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background'>
      <motion.div
        key={welcome ? 'hero' : 'faint'}
        className='absolute inset-0'
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
      >
        <AsciiField variant={welcome ? 'hero' : 'faint'} />
        {welcome && (
          <>
            <div className='absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-background to-transparent' />
            <div className='absolute inset-x-0 bottom-0 h-[120px] bg-gradient-to-t from-background to-transparent' />
          </>
        )}
      </motion.div>
      {step >= 0 && <Progress current={step} />}
      <div className='relative z-[1] flex min-h-0 flex-1 flex-col overflow-y-auto'>
        <Outlet />
      </div>
    </div>
  );
}
