import { Segmented } from '@/components/global/segmented';
import { Toggle } from '@/components/global/toggle';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';

import { WORK_COPY } from '@/constants';

import { SettingsGroup, SettingsRow } from './settings-page';

const copy = WORK_COPY.settings;
const SECTIONS = Object.keys(copy.sections) as Array<keyof typeof copy.sections>;

/** The settings of "work on this" and of the handover note. */
export function WorkFlowSettings() {
  const [template, setTemplate] = useSetting('workBranchTemplate');
  const [dirty, setDirty] = useSetting('workDirty');
  const [openEditor, setOpenEditor] = useSetting('workOpenEditor');
  const [issueStart, setIssueStart] = useSetting('workIssueStart');
  const [sections, setSections] = useSetting('handoverSections');
  return (
    <SettingsGroup title={copy.group} description={copy.groupHint}>
      <SettingsRow settingId='work-branch-template' title={copy.template} hint={copy.templateHint}>
        <Input
          aria-label={copy.template}
          value={template}
          onChange={(event) => setTemplate(event.target.value)}
          placeholder={copy.templatePlaceholder}
          className='w-64 font-mono'
        />
      </SettingsRow>
      <SettingsRow settingId='work-dirty' title={copy.dirty} hint={copy.dirtyHint}>
        <Segmented
          value={dirty}
          onChange={setDirty}
          options={(['ask', 'stash', 'worktree'] as const).map((value) => ({
            value,
            label: copy.dirtyOptions[value]
          }))}
        />
      </SettingsRow>
      <SettingsRow settingId='work-open-editor' title={copy.openEditor} hint={copy.openEditorHint}>
        <Toggle checked={openEditor} onChange={setOpenEditor} label={copy.openEditor} />
      </SettingsRow>
      <SettingsRow settingId='work-issue-start' title={copy.issueStart} hint={copy.issueStartHint}>
        <SelectField
          aria-label={copy.issueStart}
          value={issueStart}
          onValueChange={setIssueStart}
          options={(['off', 'ask', 'auto'] as const).map((value) => ({
            value,
            label: copy.issueStartOptions[value]
          }))}
        />
      </SettingsRow>
      {SECTIONS.map((section) => (
        <SettingsRow
          key={section}
          settingId={`handover-section-${section}`}
          title={`${copy.handoverSections}: ${copy.sections[section]}`}
          hint={section === SECTIONS[0] ? copy.handoverSectionsHint : undefined}
        >
          <Toggle
            checked={sections[section] !== false}
            onChange={(value) => setSections({ ...sections, [section]: value })}
            label={copy.sections[section]}
          />
        </SettingsRow>
      ))}
    </SettingsGroup>
  );
}
