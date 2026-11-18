import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { useSetting } from '@/hooks/use-setting';
import { formatBytes } from '@/lib/format';
import { commands } from '@/lib/ipc';
import { cacheSizeQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';

import { COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/general')({ component: GeneralPage });

function GeneralPage() {
  const copy = COPY.settings.general;
  const queryClient = useQueryClient();
  const { data: size } = useQuery(cacheSizeQuery);
  const [hidden, setHidden] = useSetting('sidebarHidden');
  const clear = useMutation({
    mutationFn: () => commands.clearCache(),
    onSuccess: async () => {
      // A cleared cache means commit queries must read git again.
      queryClient.removeQueries({ queryKey: ['repo'] });
      await queryClient.invalidateQueries({ queryKey: queryKeys.cacheSize });
    }
  });
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup>
        {(['reviewing', 'mine', 'mentions', 'flagged'] as const).map((id) => (
          <SettingsRow
            key={id}
            title={COPY.sidebar[id]}
            hint={id === 'reviewing' ? COPY.sidebar.showHint : undefined}
          >
            <Toggle
              checked={!hidden.includes(id)}
              onChange={(visible) =>
                setHidden(visible ? hidden.filter((item) => item !== id) : [...hidden, id])
              }
              label={COPY.sidebar[id]}
            />
          </SettingsRow>
        ))}
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow title={copy.version}>
          <span className='font-mono text-xs text-foreground-muted'>
            {__APP_VERSION__} · {__GIT_HASH__}
          </span>
        </SettingsRow>
        <SettingsRow title={copy.cache} hint={copy.cacheHint}>
          <span className='text-xs text-foreground-muted tabular-nums'>
            {size === undefined ? '…' : formatBytes(size ?? 0)}
          </span>
          <Button
            variant='secondary'
            size='sm'
            disabled={clear.isPending || !size}
            onClick={() => clear.mutate()}
          >
            {copy.clearCache}
          </Button>
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  );
}
