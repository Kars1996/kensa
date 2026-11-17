import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { Button } from '@/components/ui/button';
import { commands } from '@/lib/ipc';

import { COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/general')({ component: GeneralPage });

const CACHE_KEY = ['cache-size'] as const;

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

function GeneralPage() {
  const copy = COPY.settings.general;
  const queryClient = useQueryClient();
  const { data: size } = useQuery({
    queryKey: CACHE_KEY,
    queryFn: () => commands.getCacheSize(),
    staleTime: 0
  });
  const clear = useMutation({
    mutationFn: () => commands.clearCache(),
    onSuccess: async () => {
      // A cleared cache means commit queries must read git again.
      queryClient.removeQueries({ queryKey: ['repo'] });
      await queryClient.invalidateQueries({ queryKey: CACHE_KEY });
    }
  });
  return (
    <SettingsPage title={copy.title} description={copy.description}>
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
