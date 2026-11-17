import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { useSetting } from '@/hooks/use-setting';

import { COPY } from '@/constants';
import type { SettingKey } from '@/constants/settings';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/notifications')({ component: NotificationsPage });

type ToggleKey = Extract<
  SettingKey,
  'notifyReviewRequests' | 'notifyReReviews' | 'notifyReplies' | 'notifyApprovals'
>;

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
        <NotifyRow setting='notifyApprovals' title={copy.approvals} hint={copy.approvalsHint} />
      </SettingsGroup>
    </SettingsPage>
  );
}
