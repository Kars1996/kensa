import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { instancesQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/profile')({ component: ProfilePage });

function ProfilePage() {
  const { data: instances = [] } = useQuery(instancesQuery);
  const copy = COPY.settings.profile;
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      {instances.length === 0 ? (
        <p className='text-[13px] text-foreground-subtle'>{copy.empty}</p>
      ) : (
        <SettingsGroup>
          {instances.map((instance) => (
            <SettingsRow
              key={instance.id}
              title={instance.name || instance.username}
              hint={`${copy.user(instance.username)} · ${instance.baseUrl}`}
            >
              {instance.avatarUrl && (
                <img
                  src={instance.avatarUrl}
                  alt=''
                  className='size-8 rounded-full ring-1 ring-white/10'
                />
              )}
            </SettingsRow>
          ))}
        </SettingsGroup>
      )}
    </SettingsPage>
  );
}
