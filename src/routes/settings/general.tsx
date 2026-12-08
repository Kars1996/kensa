import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { CustomizeSidebarDialog } from '@/components/global/customize-sidebar';
import { toast } from '@/components/global/toaster';
import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select';
import { resetCommandLearning } from '@/hooks/use-command-learning';
import { useSetting } from '@/hooks/use-setting';
import { formatBytes } from '@/lib/format';
import { commands } from '@/lib/ipc';
import { cacheSizeQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { syncCloseToTray } from '@/lib/tray';
import { checkForUpdates, useUpdateState } from '@/lib/updater';

import { COPY } from '@/constants';

import { SettingsDataGroup } from './-components/settings-data';
import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/general')({ component: GeneralPage });

function GeneralPage() {
  const copy = COPY.settings.general;
  const queryClient = useQueryClient();
  const { data: size } = useQuery(cacheSizeQuery);
  const [customizing, setCustomizing] = useState(false);
  const update = useUpdateState();
  const { data: startAtLogin = false } = useQuery({
    queryKey: ['autostart'],
    queryFn: () => commands.getAutostart(),
    staleTime: 0
  });
  const changeAutostart = (enabled: boolean) =>
    void commands
      .setAutostart(enabled, startMinimized)
      .then(() => queryClient.invalidateQueries({ queryKey: ['autostart'] }))
      .catch(() => queryClient.invalidateQueries({ queryKey: ['autostart'] }));
  const [autoUpdate, setAutoUpdate] = useSetting('autoUpdate');
  const [closeToTray, setCloseToTray] = useSetting('closeToTray');
  const [startMinimized, setStartMinimized] = useSetting('startMinimized');
  const clear = useMutation({
    mutationFn: () => commands.clearCache(),
    onSuccess: async () => {
      // A cleared cache means commit queries must read git again.
      queryClient.removeQueries({ queryKey: ['repo'] });
      await queryClient.invalidateQueries({ queryKey: queryKeys.cacheSize });
    }
  });
  const [startPage, setStartPage] = useSetting('startPage');
  const [sidebarStartsCollapsed, setSidebarStartsCollapsed] = useSetting('sidebarStartsCollapsed');
  const [commandLearning, setCommandLearning] = useSetting('commandLearning');
  const [tabs, setTabs] = useSetting('tabs');
  const [alwaysOnTop, setAlwaysOnTop] = useSetting('alwaysOnTop');
  const [showDevBadge, setShowDevBadge] = useSetting('showDevBadge');
  const [confirmDestructive, setConfirmDestructive] = useSetting('confirmDestructive');
  const shell = COPY.settings.shell;
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup title={shell.startGroup}>
        <SettingsRow settingId='start-page' title={shell.startPage} hint={shell.startPageHint}>
          <SelectField
            aria-label={shell.startPage}
            value={startPage}
            onValueChange={setStartPage}
            options={(['inbox', 'issues', 'last'] as const).map((value) => ({
              value,
              label: shell.startPages[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow
          settingId='sidebar-collapsed'
          title={shell.sidebarCollapsed}
          hint={shell.sidebarCollapsedHint}
        >
          <Toggle
            checked={sidebarStartsCollapsed}
            onChange={setSidebarStartsCollapsed}
            label={shell.sidebarCollapsed}
          />
        </SettingsRow>
        <SettingsRow
          settingId='command-learning'
          title={shell.commandLearning}
          hint={shell.commandLearningHint}
        >
          <Toggle
            checked={commandLearning}
            onChange={setCommandLearning}
            label={shell.commandLearning}
          />
        </SettingsRow>
        <SettingsRow
          settingId='command-reset'
          title={shell.commandReset}
          hint={shell.commandResetHint}
        >
          <Button
            variant='secondary'
            size='sm'
            onClick={() => {
              resetCommandLearning(queryClient);
              toast(COPY.commandMenu.palette.resetDone);
            }}
          >
            {shell.commandResetButton}
          </Button>
        </SettingsRow>
        <SettingsRow settingId='tabs' title={shell.tabs} hint={shell.tabsHint}>
          <Toggle checked={tabs} onChange={setTabs} label={shell.tabs} />
        </SettingsRow>
        <SettingsRow
          settingId='sidebar-customize'
          title={COPY.sidebar.customize.title}
          hint={COPY.sidebar.customize.hint}
        >
          <Button variant='secondary' size='sm' onClick={() => setCustomizing(true)}>
            {COPY.sidebar.customize.open}
          </Button>
        </SettingsRow>
        <SettingsRow
          settingId='start-at-login'
          title={COPY.autostart.title}
          hint={COPY.autostart.hint}
        >
          <Toggle checked={startAtLogin} onChange={changeAutostart} label={COPY.autostart.title} />
        </SettingsRow>
        <SettingsRow
          settingId='start-minimized'
          title={COPY.tray.minimizedTitle}
          hint={COPY.tray.minimizedHint}
        >
          <Toggle
            checked={startMinimized}
            onChange={(value) => {
              setStartMinimized(value);
              if (startAtLogin) void commands.setAutostart(true, value);
            }}
            label={COPY.tray.minimizedTitle}
          />
        </SettingsRow>
      </SettingsGroup>
      <CustomizeSidebarDialog open={customizing} onOpenChange={setCustomizing} />
      <SettingsGroup title={shell.windowGroup}>
        <SettingsRow
          settingId='close-to-tray'
          title={COPY.tray.closeTitle}
          hint={COPY.tray.closeHint}
        >
          <Toggle
            checked={closeToTray}
            onChange={(value) => {
              setCloseToTray(value);
              syncCloseToTray(value);
            }}
            label={COPY.tray.closeTitle}
          />
        </SettingsRow>
        <SettingsRow
          settingId='always-on-top'
          title={shell.alwaysOnTop}
          hint={shell.alwaysOnTopHint}
        >
          <Toggle checked={alwaysOnTop} onChange={setAlwaysOnTop} label={shell.alwaysOnTop} />
        </SettingsRow>
        {import.meta.env.DEV && (
          <SettingsRow settingId='dev-badge' title={shell.devBadge} hint={shell.devBadgeHint}>
            <Toggle checked={showDevBadge} onChange={setShowDevBadge} label={shell.devBadge} />
          </SettingsRow>
        )}
      </SettingsGroup>
      <SettingsGroup title={shell.safetyGroup}>
        <SettingsRow
          settingId='confirm-destructive'
          title={shell.confirmDestructive}
          hint={shell.confirmDestructiveHint}
        >
          <Toggle
            checked={confirmDestructive}
            onChange={setConfirmDestructive}
            label={shell.confirmDestructive}
          />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={copy.updatesGroup}>
        <SettingsRow
          settingId='app-version'
          title={copy.version}
          hint={
            update.phase === 'current'
              ? COPY.update.current
              : update.phase === 'available'
                ? COPY.update.available(update.version ?? '')
                : update.phase === 'error'
                  ? COPY.update.error
                  : undefined
          }
        >
          <span className='font-mono text-xs text-foreground-muted'>
            {__APP_VERSION__} · {__GIT_HASH__}
          </span>
          <Button
            variant='secondary'
            size='sm'
            disabled={update.phase === 'checking' || update.phase === 'downloading'}
            onClick={() => void checkForUpdates()}
          >
            {update.phase === 'checking' ? COPY.update.checking : COPY.update.check}
          </Button>
        </SettingsRow>
        <SettingsRow settingId='auto-update' title={COPY.update.auto} hint={COPY.update.autoHint}>
          <Toggle checked={autoUpdate} onChange={setAutoUpdate} label={COPY.update.auto} />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={copy.storageGroup}>
        <SettingsRow settingId='clear-cache' title={copy.cache} hint={copy.cacheHint}>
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
      <SettingsDataGroup />
    </SettingsPage>
  );
}
