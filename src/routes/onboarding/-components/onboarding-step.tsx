import { createContext, useContext, useState, type ReactNode } from 'react';

import { useNavigate } from '@tanstack/react-router';
import { motion, useReducedMotion, type Variants } from 'motion/react';
import { FaArrowRight } from 'react-icons/fa';

import { Button } from '@/components/ui/button';

import { COPY } from '@/constants';

const EASE = [0.22, 1, 0.36, 1] as const;

/** The way the last move went, so the next screen comes in from the right side. */
let direction: 1 | -1 = 1;

type Leave = (to: string, way?: 1 | -1) => void;
const LeaveContext = createContext<Leave>(() => undefined);

/** Move to another onboarding screen after the current one has finished leaving. */
export function useLeave() {
  return useContext(LeaveContext);
}

/** A block of a screen that rises in after the one before it. */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion();
  const item: Variants = {
    hidden: { opacity: 0, y: reduced ? 0 : 14 },
    enter: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
    exit: { opacity: 0, transition: { duration: 0.15 } }
  };
  return (
    <motion.div variants={item} className={className}>
      {children}
    </motion.div>
  );
}

type FrameProps = {
  children: ReactNode;
  /** Screens that are not a numbered step, such as the welcome, pass a custom footer. */
  className?: string;
};

/**
 * Every onboarding screen sits in this. It slides and fades in from the side the user came from,
 * staggers its blocks, and slides out before the next screen mounts. With reduced motion it only
 * fades.
 */
export function OnboardingFrame({ children, className }: FrameProps) {
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const [leaving, setLeaving] = useState<{ to: string; way: 1 | -1 } | null>(null);
  const slide = reduced ? 0 : 36;

  const frame: Variants = {
    hidden: { opacity: 0, x: slide * direction },
    enter: {
      opacity: 1,
      x: 0,
      transition: { duration: 0.5, ease: EASE, staggerChildren: 0.07, delayChildren: 0.05 }
    },
    exit: (way: 1 | -1) => ({
      opacity: 0,
      x: -slide * way,
      transition: { duration: 0.22, ease: [0.4, 0, 1, 1] }
    })
  };

  const leave: Leave = (to, way = 1) => {
    direction = way;
    setLeaving({ to, way });
  };

  return (
    <LeaveContext.Provider value={leave}>
      <motion.div
        variants={frame}
        custom={leaving?.way ?? 1}
        initial='hidden'
        animate={leaving ? 'exit' : 'enter'}
        onAnimationComplete={(definition) => {
          if (definition === 'exit' && leaving) void navigate({ to: leaving.to });
        }}
        className={className}
      >
        {children}
      </motion.div>
    </LeaveContext.Provider>
  );
}

type StepProps = {
  title: string;
  subtitle: string;
  eyebrow: string;
  children: ReactNode;
  canContinue: boolean;
  /** Runs when the user presses Continue. Return `false` to stay. */
  onContinue: () => Promise<boolean | void> | boolean | void;
  continueLabel?: string;
  busy?: boolean;
  backTo?: string;
  nextTo: string;
  skipLabel?: string;
  /** Where Skip goes. Defaults to `nextTo`. */
  skipTo?: string;
};

/** The frame of one numbered step: heading, content, and the Back and Continue buttons. */
export function OnboardingStep(props: StepProps) {
  return (
    <OnboardingFrame className='mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center px-6 py-10'>
      <StepBody {...props} />
    </OnboardingFrame>
  );
}

function StepBody({
  title,
  subtitle,
  eyebrow,
  children,
  canContinue,
  onContinue,
  continueLabel,
  busy,
  backTo,
  nextTo,
  skipLabel,
  skipTo
}: StepProps) {
  const leave = useLeave();
  const copy = COPY.onboarding;
  const proceed = async () => {
    const result = await onContinue();
    if (result !== false) leave(nextTo, 1);
  };
  return (
    <>
      <Reveal>
        <p className='text-xs font-medium text-foreground-subtle'>{eyebrow}</p>
        <h1 className='mt-1.5 text-[30px] leading-9 font-semibold tracking-[-0.02em]'>{title}</h1>
        <p className='mt-2 text-[14px] leading-6 text-foreground-muted'>{subtitle}</p>
      </Reveal>
      <Reveal className='mt-7 flex flex-col gap-5'>{children}</Reveal>
      <Reveal className='mt-9 flex items-center gap-2'>
        {backTo ? (
          <Button variant='ghost' onClick={() => leave(backTo, -1)}>
            {copy.back}
          </Button>
        ) : (
          <span />
        )}
        <span className='flex-1' />
        {skipLabel && (
          <Button variant='ghost' onClick={() => leave(skipTo ?? nextTo, 1)}>
            {skipLabel}
          </Button>
        )}
        <Button disabled={!canContinue || busy} onClick={() => void proceed()}>
          {busy ? copy.working : (continueLabel ?? copy.continue)}
          <FaArrowRight size={11} />
        </Button>
      </Reveal>
    </>
  );
}
