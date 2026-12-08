import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';

import { COPY } from '@/constants';
import type { SettingKey } from '@/constants/settings';

import { useOnboardingSetting } from './-components/dry-run';
import { OnboardingStep } from './-components/onboarding-step';

export const Route = createFileRoute('/onboarding/alerts')({ component: AlertsStep });

const copy = COPY.onboarding.alerts;

type SwitchKey = Extract<
  SettingKey,
  'notifyReviewRequests' | 'notifyReReviews' | 'notifyReplies' | 'aiEnabled'
>;

function SwitchRow({ setting, title, hint }: { setting: SwitchKey; title: string; hint?: string }) {
  const [value, setValue] = useOnboardingSetting(setting);
  return (
    <div className='flex items-center gap-4 border-b border-line-subtle px-4 py-3 last:border-b-0'>
      <div className='min-w-0 flex-1'>
        <p className='text-[13.5px]'>{title}</p>
        {hint && <p className='mt-0.5 text-xs leading-4 text-foreground-subtle'>{hint}</p>}
      </div>
      <Toggle checked={value} onChange={setValue} label={title} />
    </div>
  );
}

/** What to be told about, and whether to use AI. Both are the same settings as in Settings. */
function AlertsStep() {
  const notifications = COPY.settings.notifications;
  return (
    <OnboardingStep
      title={copy.title}
      subtitle={copy.subtitle}
      backTo='/onboarding/preferences'
      nextTo='/onboarding/flags'
      canContinue
      onContinue={() => undefined}
    >
      <div>
        <p className='mb-2 text-[13px] font-medium'>{copy.notify}</p>
        <div className='rounded-xl bg-card ring-1 ring-line'>
          <SwitchRow setting='notifyReviewRequests' title={notifications.reviewRequests} />
          <SwitchRow setting='notifyReReviews' title={notifications.reReviews} />
          <SwitchRow setting='notifyReplies' title={notifications.replies} />
        </div>
      </div>
      <div className='rounded-xl bg-card ring-1 ring-line'>
        <SwitchRow setting='aiEnabled' title={copy.aiTitle} hint={copy.aiHint} />
      </div>
      <p className='px-1 text-xs leading-4 text-foreground-subtle'>{copy.aiNext}</p>
    </OnboardingStep>
  );
}
