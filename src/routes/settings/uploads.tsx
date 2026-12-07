import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSetting } from '@/hooks/use-setting';
import { commands, describeError } from '@/lib/ipc';

import { S3_COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/uploads')({ component: UploadsPage });

const copy = S3_COPY.settings;

function UploadsPage() {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useSetting('uploadsS3');
  const [config, setConfig] = useSetting('uploadsS3Config');
  const [secret, setSecret] = useState('');
  const { data: secretSaved = false } = useQuery({
    queryKey: ['s3-secret-saved'],
    queryFn: () => commands.s3SecretSaved()
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['s3-secret-saved'] });
  const saveSecret = useMutation({
    mutationFn: () => commands.s3SetSecret(secret),
    onSuccess: async () => {
      setSecret('');
      await refresh();
    }
  });
  const clearSecret = useMutation({
    mutationFn: () => commands.s3ClearSecret(),
    onSuccess: async () => {
      setEnabled(false);
      await refresh();
    }
  });
  const test = useMutation({ mutationFn: () => commands.s3Test(config) });

  const change = <K extends keyof typeof config>(key: K, value: (typeof config)[K]) => {
    test.reset();
    setConfig({ ...config, [key]: value });
  };
  const ready = secretSaved && config.bucket.trim() !== '' && config.accessKeyId.trim() !== '';
  const field = (
    key: 'endpoint' | 'bucket' | 'region' | 'prefix' | 'publicUrl' | 'accessKeyId',
    placeholder: string
  ) => (
    <Input
      aria-label={copy[key]}
      value={config[key]}
      onChange={(event) => change(key, event.target.value)}
      placeholder={placeholder}
      autoComplete='off'
      spellCheck={false}
      className='w-72 font-mono'
    />
  );

  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup>
        <SettingsRow
          settingId='uploads-s3'
          title={copy.useAll}
          hint={ready || enabled ? copy.useAllHint : copy.useAllNeedsSetup}
        >
          <Toggle
            checked={enabled}
            onChange={(value) => {
              // It stays off until the bucket can take a file.
              if (ready || !value) setEnabled(value);
            }}
            label={copy.useAll}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={copy.bucketGroup}>
        <SettingsRow settingId='uploads-s3-endpoint' title={copy.endpoint} hint={copy.endpointHint}>
          {field('endpoint', 'https://s3.amazonaws.com')}
        </SettingsRow>
        <SettingsRow settingId='uploads-s3-bucket' title={copy.bucket} hint={copy.bucketHint}>
          {field('bucket', 'my-screenshots')}
        </SettingsRow>
        <SettingsRow settingId='uploads-s3-region' title={copy.region} hint={copy.regionHint}>
          {field('region', 'us-east-1')}
        </SettingsRow>
        <SettingsRow settingId='uploads-s3-prefix' title={copy.prefix} hint={copy.prefixHint}>
          {field('prefix', 'kensa/')}
        </SettingsRow>
        <SettingsRow
          settingId='uploads-s3-public-url'
          title={copy.publicUrl}
          hint={copy.publicUrlHint}
        >
          {field('publicUrl', 'https://cdn.example.com')}
        </SettingsRow>
        <SettingsRow
          settingId='uploads-s3-path-style'
          title={copy.pathStyle}
          hint={copy.pathStyleHint}
        >
          <Toggle
            checked={config.pathStyle}
            onChange={(value) => change('pathStyle', value)}
            label={copy.pathStyle}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title={copy.keysGroup}>
        <SettingsRow
          settingId='uploads-s3-access-key'
          title={copy.accessKeyId}
          hint={copy.accessKeyIdHint}
        >
          {field('accessKeyId', 'AKIA…')}
        </SettingsRow>
        <SettingsRow
          settingId='uploads-s3-secret'
          title={copy.secret}
          hint={secretSaved ? copy.secretHintSaved : copy.secretHintNone}
        >
          <Input
            type='password'
            aria-label={copy.secret}
            autoComplete='off'
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            placeholder={secretSaved ? copy.secretSavedPlaceholder : copy.secretPlaceholder}
            className='w-56 font-mono'
          />
          <Button
            variant='secondary'
            size='sm'
            disabled={!secret.trim() || saveSecret.isPending}
            onClick={() => {
              test.reset();
              saveSecret.mutate();
            }}
          >
            {copy.saveSecret}
          </Button>
          {secretSaved && (
            <Button variant='ghost' size='sm' onClick={() => clearSecret.mutate()}>
              {copy.removeSecret}
            </Button>
          )}
        </SettingsRow>
        {saveSecret.isError && (
          <p role='alert' className='px-4 py-2 text-[13px] text-negative'>
            {describeError(saveSecret.error)}
          </p>
        )}
      </SettingsGroup>

      <SettingsGroup>
        <SettingsRow settingId='uploads-s3-test' title={copy.test} hint={copy.testHint}>
          <Button
            variant='secondary'
            size='sm'
            disabled={test.isPending || !ready}
            onClick={() => test.mutate()}
          >
            {test.isPending ? copy.testing : copy.testButton}
          </Button>
        </SettingsRow>
        {test.isSuccess && (
          <p role='status' className='px-4 py-3 text-[13px] break-all text-foreground-muted'>
            {copy.testOk(test.data)}
          </p>
        )}
        {test.isError && (
          <p role='alert' className='px-4 py-3 text-[13px] break-all text-negative'>
            {describeError(test.error)}
          </p>
        )}
      </SettingsGroup>
    </SettingsPage>
  );
}
