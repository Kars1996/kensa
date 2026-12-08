import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { useSetting } from '@/hooks/use-setting';

import { COPY } from '@/constants';

import { isDryRun, useOnboardingSetting } from './-components/dry-run';
import { OnboardingStep } from './-components/onboarding-step';

export const Route = createFileRoute('/onboarding/flags')({ component: FlagsStep });

const copy = COPY.onboarding.flags;

/** The starter flag rules and what to be told about. Both are the same settings as in Settings. */
function FlagsStep() {
  const [rules, setRules] = useOnboardingSetting('flagRules');
  const [, setDone] = useSetting('onboardingCompletedAt');
  return (
    <OnboardingStep
      title={copy.title}
      subtitle={copy.subtitle}
      backTo='/onboarding/alerts'
      nextTo='/onboarding/ready'
      continueLabel={copy.finish}
      canContinue
      onContinue={() => {
        if (!isDryRun()) setDone(Date.now());
      }}
    >
      <div className='rounded-xl bg-card ring-1 ring-line'>
        {rules.map((rule) => (
          <div
            key={rule.id}
            className='flex items-center gap-4 border-b border-line-subtle px-4 py-3 last:border-b-0'
          >
            <div className='min-w-0 flex-1'>
              <p className='text-[13.5px] font-medium'>{rule.name}</p>
              <p className='truncate font-mono text-xs text-foreground-subtle'>
                {rule.kind === 'large'
                  ? COPY.settings.flags.largeHint(rule.threshold)
                  : rule.patterns.join(', ')}
              </p>
            </div>
            <Toggle
              checked={rule.enabled}
              onChange={(enabled) =>
                setRules(rules.map((item) => (item.id === rule.id ? { ...item, enabled } : item)))
              }
              label={rule.name}
            />
          </div>
        ))}
      </div>
    </OnboardingStep>
  );
}
