import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';

import { COPY } from '@/constants';
import type { SettingKey } from '@/constants/settings';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/notifications')({ component: NotificationsPage });

type ToggleKey = Extract<SettingKey, 'notifyReviewRequests' | 'notifyReReviews' | 'notifyReplies'>;

function NotifyRow({ setting, title, hint }: { setting: ToggleKey; title: string; hint: string }) {
  const [value, setValue] = useSetting(setting);
  return (
    <SettingsRow title={title} hint={hint}>
      <Toggle checked={value} onChange={setValue} label={title} />
    </SettingsRow>
  );
}

function NotificationsPage() {
  const copy = COPY.settings.notifications;
  const [quiet, setQuiet] = useSetting('quietHours');
  const [hour, setHour] = useSetting('snoozeHour');
  const [from, setFrom] = useSetting('quietFrom');
  const [to, setTo] = useSetting('quietTo');
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup>
        <NotifyRow
          setting='notifyReviewRequests'
          title={copy.reviewRequests}
          hint={copy.reviewRequestsHint}
        />
        <NotifyRow setting='notifyReReviews' title={copy.reReviews} hint={copy.reReviewsHint} />
        <NotifyRow setting='notifyReplies' title={copy.replies} hint={copy.repliesHint} />
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow title={copy.snoozeHour} hint={copy.snoozeHourHint}>
          <SelectField
            aria-label={copy.snoozeHour}
            value={String(hour)}
            onValueChange={(value) => setHour(Number(value))}
            options={[6, 7, 8, 9, 10, 11, 12].map((value) => ({
              value: String(value),
              label: `${String(value).padStart(2, '0')}:00`
            }))}
          />
        </SettingsRow>
        <SettingsRow title={copy.quiet} hint={copy.quietHint}>
          <Toggle checked={quiet} onChange={setQuiet} label={copy.quiet} />
        </SettingsRow>
        {quiet && (
          <SettingsRow title={copy.quietBetween} hint={copy.quietBetweenHint}>
            <Input
              type='time'
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className='w-28'
            />
            <span className='text-xs text-foreground-subtle'>{copy.quietTo}</span>
            <Input
              type='time'
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className='w-28'
            />
          </SettingsRow>
        )}
      </SettingsGroup>
    </SettingsPage>
  );
}
