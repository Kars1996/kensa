import { Toggle } from '@/components/global/toggle';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';

import { WORK_COPY } from '@/constants';

import { SettingsGroup, SettingsRow } from './settings-page';

const copy = WORK_COPY.judge.settings;

/** The two settings of the comment judge that the feature list does not hold. */
export function JudgeSettings() {
  const [auto, setAuto] = useSetting('judgeAuto');
  const [max, setMax] = useSetting('judgeMaxThreads');
  return (
    <SettingsGroup>
      <SettingsRow settingId='judge-auto' title={copy.auto} hint={copy.autoHint}>
        <Toggle checked={auto} onChange={setAuto} label={copy.auto} />
      </SettingsRow>
      <SettingsRow settingId='judge-max' title={copy.max} hint={copy.maxHint}>
        <SelectField
          aria-label={copy.max}
          value={String(max)}
          onValueChange={(value) => setMax(Number(value))}
          options={[6, 12, 24, 48].map((value) => ({ value: String(value), label: String(value) }))}
        />
      </SettingsRow>
    </SettingsGroup>
  );
}
