import { useEffect } from 'react';

import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router';
import { motion } from 'motion/react';

import { AsciiField } from '@/components/brand/ascii-field';

import { COPY } from '@/constants';

import { isDryRun, setDryRun } from './-components/dry-run';

export const Route = createFileRoute('/onboarding')({ component: OnboardingLayout });

const STEPS = ['connect', 'github', 'repos', 'preferences', 'flags'] as const;

const LABELS = [
  COPY.onboarding.connect.eyebrow,
  COPY.onboarding.github.eyebrow,
  COPY.onboarding.repos.eyebrow,
  COPY.onboarding.preferences.eyebrow,
  COPY.onboarding.flags.eyebrow
];

/** Five segments of 44 by 3, finished ones solid and the current one in the brand gradient, with the step named under them. */
function Progress({ current }: { current: number }) {
  return (
    <div className='absolute top-[22px] left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2.5'>
      <div className='flex gap-1.5'>
        {STEPS.map((step, index) => (
          <span key={step} className='h-[3px] w-11 overflow-hidden rounded-sm bg-surface-3'>
            <motion.span
              className='block h-full origin-left rounded-sm'
              style={{
                background: index === current ? 'var(--gradient-brand)' : 'var(--foreground)'
              }}
              initial={false}
              animate={{ scaleX: index <= current ? 1 : 0 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            />
          </span>
        ))}
      </div>
      <motion.span
        key={current}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className='text-xs text-foreground-subtle'
      >
        {LABELS[current]}
      </motion.span>
    </div>
  );
}

/** The window of first run: a wave field behind, a progress bar on top, one screen at a time. */
function OnboardingLayout() {
  const { pathname } = useLocation();
  const step = STEPS.findIndex((name) => pathname === `/onboarding/${name}`);
  const welcome = pathname === '/onboarding' || pathname === '/onboarding/';
  const dry = isDryRun();
  // A dry run ends when onboarding is left.
  useEffect(() => () => setDryRun(false), []);
  return (
    <div className='relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background'>
      {/* One field for every screen, so the motion never restarts. Only its strength changes. */}
      <motion.div
        className='absolute inset-0'
        initial={{ opacity: 0 }}
        animate={{ opacity: welcome ? 1 : 0.55 }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
      >
        <AsciiField />
      </motion.div>
      <motion.div
        aria-hidden
        className='pointer-events-none absolute inset-0'
        style={{
          background:
            'radial-gradient(ellipse 44% 48% at 50% 50%, var(--background) 50%, transparent 100%)'
        }}
        animate={{ opacity: welcome ? 1 : 0 }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
      />
      <motion.div
        aria-hidden
        className='pointer-events-none absolute inset-0'
        style={{
          background:
            'radial-gradient(ellipse 30% 62% at 50% 50%, var(--background) 60%, transparent 100%)'
        }}
        animate={{ opacity: welcome ? 0 : 1 }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
      />
      <motion.div
        aria-hidden
        className='pointer-events-none absolute inset-0'
        animate={{ opacity: welcome ? 1 : 0 }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
      >
        <div className='absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-background to-transparent' />
        <div className='absolute inset-x-0 bottom-0 h-[120px] bg-gradient-to-t from-background to-transparent' />
      </motion.div>
      {step >= 0 && <Progress current={step} />}
      {dry && (
        <span className='absolute top-3 left-12 z-30 rounded-md bg-warning/15 px-2 py-0.5 text-[11px] text-warning'>
          {COPY.onboarding.dry}
        </span>
      )}
      <div className='no-scrollbar relative z-[1] flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-none'>
        <Outlet />
      </div>
    </div>
  );
}
