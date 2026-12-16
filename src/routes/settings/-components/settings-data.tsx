import { useState } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { open, save } from '@tauri-apps/plugin-dialog';

import { toast } from '@/components/global/toaster';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { commands, describeError } from '@/lib/ipc';
import { read, write } from '@/lib/notify';
import { settingsQuery } from '@/lib/queries';
import { useShellActions } from '@/lib/shell-context';
import { syncCloseToTray } from '@/lib/tray';

import { COPY } from '@/constants';
import { SETTING_DEFAULTS, type SettingKey } from '@/constants/settings';

import { buildExport, parseImport, resettableKeys } from '../-lib/settings-io';
import { SettingsGroup, SettingsRow } from './settings-page';

const FILTERS = [{ name: 'JSON', extensions: ['json'] }];

// The key is only known at run time. The settings file check keeps each value of the right kind.
const writeAny = write as (
  client: ReturnType<typeof useQueryClient>,
  key: SettingKey,
  value: unknown
) => void;

/** Export, import and reset: the group at the end of the General page. */
export function SettingsDataGroup() {
  const copy = COPY.settings.shell;
  const client = useQueryClient();
  const { data: saved } = useQuery(settingsQuery);
  const { showError } = useShellActions();
  const [confirming, setConfirming] = useState(false);

  const exportFile = async () => {
    try {
      const path = await save({ defaultPath: 'kensa-settings.json', filters: FILTERS });
      if (!path) return;
      const { text, count } = buildExport(saved ?? {}, SETTING_DEFAULTS);
      await commands.writeSettingsFile(path, text);
      toast(copy.exported(count));
    } catch (error) {
      showError(copy.export, describeError(error));
    }
  };

  const importFile = async () => {
    try {
      const path = await open({ multiple: false, filters: FILTERS });
      if (typeof path !== 'string') return;
      const accepted = parseImport(await commands.readSettingsFile(path), SETTING_DEFAULTS);
      if (!accepted) {
        showError(copy.import, copy.importFailed);
        return;
      }
      for (const [key, value] of Object.entries(accepted))
        writeAny(client, key as SettingKey, value);
      syncCloseToTray(read(client, 'closeToTray'));
      toast(copy.imported(Object.keys(accepted).length));
    } catch (error) {
      showError(copy.import, describeError(error));
    }
  };

  const reset = () => {
    for (const key of resettableKeys(SETTING_DEFAULTS)) {
      writeAny(client, key as SettingKey, SETTING_DEFAULTS[key as SettingKey]);
    }
    syncCloseToTray(read(client, 'closeToTray'));
    setConfirming(false);
    toast(copy.resetDone);
  };

  return (
    <>
      <SettingsGroup title={copy.dataGroup}>
        <SettingsRow settingId='export-settings' title={copy.export} hint={copy.exportHint}>
          <Button variant='secondary' size='sm' onClick={() => void exportFile()}>
            {copy.exportButton}
          </Button>
        </SettingsRow>
        <SettingsRow settingId='import-settings' title={copy.import} hint={copy.importHint}>
          <Button variant='secondary' size='sm' onClick={() => void importFile()}>
            {copy.importButton}
          </Button>
        </SettingsRow>
        <SettingsRow settingId='reset-settings' title={copy.reset} hint={copy.resetHint}>
          <Button variant='secondary' size='sm' onClick={() => setConfirming(true)}>
            {copy.resetButton}
          </Button>
        </SettingsRow>
      </SettingsGroup>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className='sm:max-w-md'>
          <DialogHeader>
            <DialogTitle>{copy.resetTitle}</DialogTitle>
            <DialogDescription>{copy.resetBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='ghost' onClick={() => setConfirming(false)}>
              {copy.cancel}
            </Button>
            <Button variant='destructive' onClick={reset}>
              {copy.resetConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
