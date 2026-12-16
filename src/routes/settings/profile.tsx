import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { appDataDir } from '@tauri-apps/api/path';
import { openPath } from '@tauri-apps/plugin-opener';

import { Avatar } from '@/components/global/avatar';
import { Private } from '@/components/global/private';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useProfile } from '@/hooks/use-profile';
import { commands } from '@/lib/ipc';
import { isMac, isWindows } from '@/lib/platform';
import { instancesQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';
import { avatarFromFile } from './-lib/avatar-file';

export const Route = createFileRoute('/settings/profile')({ component: ProfilePage });

function ProfilePage() {
  const { data: instances = [] } = useQuery(instancesQuery);
  const queryClient = useQueryClient();
  const copy = COPY.settings.profile;
  const [confirming, setConfirming] = useState(false);
  const profile = useProfile();
  const { showError } = useShellActions();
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
      <SettingsGroup title={COPY.settings.groups.you}>
        <SettingsRow settingId='profile-name' title={copy.you} hint={copy.youHint}>
          <Avatar
            name={profile.name || '?'}
            instanceId={profile.instanceId}
            src={profile.avatar}
            size={40}
          />
          <Input
            value={profile.customName}
            onChange={(event) => profile.setCustomName(event.target.value)}
            placeholder={profile.name || copy.namePlaceholder}
            className='w-48'
            aria-label={copy.name}
          />
        </SettingsRow>
        <SettingsRow settingId='profile-picture' title={copy.picture} hint={copy.pictureHint}>
          <label className='inline-flex h-8 cursor-pointer items-center rounded-lg bg-secondary px-3 text-[13px] font-medium transition-colors hover:bg-secondary/80'>
            {copy.choosePicture}
            <input
              type='file'
              accept='image/*'
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                void avatarFromFile(file)
                  .then(profile.setCustomAvatar)
                  .catch(() => showError(copy.pictureFailed, copy.pictureFailedBody));
              }}
            />
          </label>
          {profile.customAvatar && (
            <Button variant='ghost' size='sm' onClick={() => profile.setCustomAvatar('')}>
              {copy.useHostPicture}
            </Button>
          )}
        </SettingsRow>
      </SettingsGroup>
      {instances.length === 0 ? (
        <p className='text-[13px] text-foreground-subtle'>{copy.empty}</p>
      ) : (
        <SettingsGroup title={COPY.settings.groups.accounts}>
          {instances.map((instance) => (
            <SettingsRow
              key={instance.id}
              title={<Private kind='name'>{instance.name || instance.username}</Private>}
              hint={
                <>
                  <Private kind='name'>{copy.user(instance.username)}</Private> ·{' '}
                  <Private kind='path'>{instance.baseUrl}</Private>
                </>
              }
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
      <SettingsGroup title={COPY.settings.groups.device}>
        <SettingsRow
          settingId='device-data'
          title={copy.device}
          hint={copy.deviceHint(system, __APP_VERSION__)}
        >
          <Button
            variant='secondary'
            size='sm'
            onClick={() => void appDataDir().then((path) => openPath(path))}
          >
            {copy.openData}
          </Button>
        </SettingsRow>
        <SettingsRow settingId='sign-out' title={copy.signOut} hint={copy.signOutHint}>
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
