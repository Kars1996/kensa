import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { CustomizeSidebarDialog } from '@/components/global/customize-sidebar';
import { Button } from '@/components/ui/button';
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
  const [customizing, setCustomizing] = useState(false);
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
        <SettingsRow title={COPY.sidebar.customize.title} hint={COPY.sidebar.customize.hint}>
          <Button variant='secondary' size='sm' onClick={() => setCustomizing(true)}>
            {COPY.sidebar.customize.open}
          </Button>
        </SettingsRow>
      </SettingsGroup>
      <CustomizeSidebarDialog open={customizing} onOpenChange={setCustomizing} />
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
