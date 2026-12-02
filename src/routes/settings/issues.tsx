import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import { useIssueDisplay } from '@/lib/issues-display';

import { COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/issues')({ component: IssuesSettingsPage });

const copy = COPY.settings.issues;

function IssuesSettingsPage() {
  const [confirmDelete, setConfirmDelete] = useSetting('issuesConfirmDelete');
  const [allowDestroy, setAllowDestroy] = useSetting('issuesAllowDestroy');
  const [openAs, setOpenAs] = useSetting('issuesOpenAs');
  const [openScope, setOpenScope] = useSetting('issuesOpenScope');
  const [openClosed, setOpenClosed] = useSetting('issuesOpenClosed');
  const { shows, set } = useIssueDisplay();

  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup>
        <SettingsRow settingId='issues-open-as' title={copy.openAs} hint={copy.openAsHint}>
          <SelectField
            aria-label={copy.openAs}
            value={openAs}
            onValueChange={setOpenAs}
            options={(['last', 'list', 'board', 'tree'] as const).map((value) => ({
              value,
              label: copy.openAsOptions[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='issues-open-scope' title={copy.openScope} hint={copy.openScopeHint}>
          <SelectField
            aria-label={copy.openScope}
            value={openScope}
            onValueChange={setOpenScope}
            options={(['last', 'assigned', 'sprint', 'recent', 'created', 'all'] as const).map(
              (value) => ({ value, label: copy.openScopeOptions[value] })
            )}
          />
        </SettingsRow>
        <SettingsRow
          settingId='issues-open-closed'
          title={copy.openClosed}
          hint={copy.openClosedHint}
        >
          <SelectField
            aria-label={copy.openClosed}
            value={openClosed}
            onValueChange={setOpenClosed}
            options={(['last', 'show', 'hide'] as const).map((value) => ({
              value,
              label: copy.openClosedOptions[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow
          settingId='issues-pull-requests'
          title={copy.pullRequests}
          hint={copy.pullRequestsHint}
        >
          <Toggle
            checked={shows('pullRequests')}
            onChange={(value) => set('pullRequests', value)}
            label={copy.pullRequests}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsRow
          settingId='issues-confirm-delete'
          title={copy.confirmDelete}
          hint={copy.confirmDeleteHint}
        >
          <Toggle checked={confirmDelete} onChange={setConfirmDelete} label={copy.confirmDelete} />
        </SettingsRow>
        <SettingsRow
          settingId='issues-allow-destroy'
          title={copy.allowDestroy}
          hint={copy.allowDestroyHint}
        >
          <Toggle checked={allowDestroy} onChange={setAllowDestroy} label={copy.allowDestroy} />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  );
}
