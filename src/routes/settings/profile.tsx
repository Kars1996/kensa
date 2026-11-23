import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { appDataDir } from '@tauri-apps/api/path';
import { openPath } from '@tauri-apps/plugin-opener';

import { Avatar } from '@/components/global/avatar';
import { Button } from '@/components/ui/button';
import { commands } from '@/lib/ipc';
import { isMac, isWindows } from '@/lib/platform';
import { instancesQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';

import { COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/profile')({ component: ProfilePage });

function ProfilePage() {
  const { data: instances = [] } = useQuery(instancesQuery);
  const queryClient = useQueryClient();
  const copy = COPY.settings.profile;
  const [confirming, setConfirming] = useState(false);
  const signOut = useMutation({
    mutationFn: async () => {
      for (const instance of instances) await commands.removeInstance(instance.id);
    },
    onSuccess: async () => {
      setConfirming(false);
      await queryClient.invalidateQueries({ queryKey: queryKeys.instances });
      await queryClient.invalidateQueries({ queryKey: queryKeys.inbox });
    }
  });
  const system = isMac ? 'macOS' : isWindows ? 'Windows' : 'Linux';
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
              <Avatar
                name={instance.name || instance.username}
                instanceId={instance.id}
                src={instance.avatarUrl}
                size={32}
              />
            </SettingsRow>
          ))}
        </SettingsGroup>
      )}
      <SettingsGroup>
        <SettingsRow title={copy.device} hint={copy.deviceHint(system, __APP_VERSION__)}>
          <Button
            variant='secondary'
            size='sm'
            onClick={() => void appDataDir().then((path) => openPath(path))}
          >
            {copy.openData}
          </Button>
        </SettingsRow>
        <SettingsRow title={copy.signOut} hint={copy.signOutHint}>
          <Button
            variant={confirming ? 'destructive' : 'secondary'}
            size='sm'
            disabled={instances.length === 0 || signOut.isPending}
            onClick={() => (confirming ? signOut.mutate() : setConfirming(true))}
            onBlur={() => setConfirming(false)}
          >
            {confirming ? copy.confirmSignOut : copy.signOutButton}
          </Button>
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  );
}
