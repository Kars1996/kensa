import { createFileRoute } from '@tanstack/react-router';

import { toast } from '@/components/global/toaster';
import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import { commands, describeError } from '@/lib/ipc';

import { PERSONAL_COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/notes')({ component: NotesSettingsPage });

const copy = PERSONAL_COPY.settings;

function NotesSettingsPage() {
  const [onRequests, setOnRequests] = useSetting('personalOnRequests');
  const [onIssues, setOnIssues] = useSetting('personalOnIssues');
  const [onBranches, setOnBranches] = useSetting('personalOnBranches');
  const [badge, setBadge] = useSetting('personalBadge');
  const [placement, setPlacement] = useSetting('personalPlacement');
  const [defaultScope, setDefaultScope] = useSetting('personalDefaultScope');
  const [sort, setSort] = useSetting('personalSort');
  const [doneMode, setDoneMode] = useSetting('personalDoneMode');
  const [doneDays, setDoneDays] = useSetting('personalDoneDays');
  const [format, setFormat] = useSetting('personalFormat');
  const [confirmDelete, setConfirmDelete] = useSetting('personalConfirmDelete');
  const [remind, setRemind] = useSetting('personalRemind');

  const exportAll = async () => {
    try {
      await navigator.clipboard.writeText(await commands.personalExport());
      toast(copy.exported);
    } catch (error) {
      toast(describeError(error), { tone: 'error' });
    }
  };

  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup title={copy.showGroup}>
        <SettingsRow
          settingId='notes-on-requests'
          title={copy.showRequests}
          hint={copy.showRequestsHint}
        >
          <Toggle checked={onRequests} onChange={setOnRequests} label={copy.showRequests} />
        </SettingsRow>
        <SettingsRow settingId='notes-on-issues' title={copy.showIssues} hint={copy.showIssuesHint}>
          <Toggle checked={onIssues} onChange={setOnIssues} label={copy.showIssues} />
        </SettingsRow>
        <SettingsRow
          settingId='notes-on-branches'
          title={copy.showBranches}
          hint={copy.showBranchesHint}
        >
          <Toggle checked={onBranches} onChange={setOnBranches} label={copy.showBranches} />
        </SettingsRow>
        <SettingsRow settingId='notes-badge' title={copy.badge} hint={copy.badgeHint}>
          <Toggle checked={badge} onChange={setBadge} label={copy.badge} />
        </SettingsRow>
        <SettingsRow settingId='notes-placement' title={copy.placement} hint={copy.placementHint}>
          <SelectField
            aria-label={copy.placement}
            value={placement}
            onValueChange={setPlacement}
            options={(['side', 'below'] as const).map((value) => ({
              value,
              label: copy.placements[value]
            }))}
          />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={copy.listGroup}>
        <SettingsRow
          settingId='notes-default-scope'
          title={copy.defaultScope}
          hint={copy.defaultScopeHint}
        >
          <SelectField
            aria-label={copy.defaultScope}
            value={defaultScope}
            onValueChange={setDefaultScope}
            options={(['here', 'general'] as const).map((value) => ({
              value,
              label: copy.defaultScopes[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='notes-sort' title={copy.sort} hint={copy.sortHint}>
          <SelectField
            aria-label={copy.sort}
            value={sort}
            onValueChange={setSort}
            options={(['manual', 'newest', 'oldest'] as const).map((value) => ({
              value,
              label: copy.sorts[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='notes-done' title={copy.doneMode} hint={copy.doneModeHint}>
          <SelectField
            aria-label={copy.doneMode}
            value={doneMode}
            onValueChange={setDoneMode}
            options={(['show', 'hide', 'afterDays'] as const).map((value) => ({
              value,
              label: copy.doneModes[value]
            }))}
          />
        </SettingsRow>
        {doneMode === 'afterDays' && (
          <SettingsRow settingId='notes-done-days' title={copy.doneDays} hint={copy.doneDaysHint}>
            <SelectField
              aria-label={copy.doneDays}
              value={doneDays}
              onValueChange={setDoneDays}
              options={[1, 3, 7, 14, 30].map((value) => ({ value, label: copy.days(value) }))}
            />
          </SettingsRow>
        )}
        <SettingsRow settingId='notes-format' title={copy.format} hint={copy.formatHint}>
          <SelectField
            aria-label={copy.format}
            value={format}
            onValueChange={setFormat}
            options={(['markdown', 'plain'] as const).map((value) => ({
              value,
              label: copy.formats[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow
          settingId='notes-confirm-delete'
          title={copy.confirmDelete}
          hint={copy.confirmDeleteHint}
        >
          <Toggle checked={confirmDelete} onChange={setConfirmDelete} label={copy.confirmDelete} />
        </SettingsRow>
        <SettingsRow settingId='notes-remind' title={copy.remind} hint={copy.remindHint}>
          <Toggle checked={remind} onChange={setRemind} label={copy.remind} />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={copy.dataGroup}>
        <SettingsRow settingId='notes-export' title={copy.export} hint={copy.exportHint}>
          <Button variant='secondary' size='sm' onClick={() => void exportAll()}>
            {copy.export}
          </Button>
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  );
}
