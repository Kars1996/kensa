import { useState } from 'react';

import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import { SCALE_MAX, SCALE_MIN, SCALE_STEP } from '@/lib/display';

import { COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/appearance')({ component: AppearancePage });

const SCALES = Array.from(
  { length: (SCALE_MAX - SCALE_MIN) / SCALE_STEP + 1 },
  (_, index) => SCALE_MIN + index * SCALE_STEP
);

/** A font family typed in a box. It is saved when the box loses focus or Enter is pressed. */
function MonoFontInput() {
  const copy = COPY.settings.appearance;
  const [saved, setSaved] = useSetting('monoFont');
  const [draft, setDraft] = useState(saved);
  const commit = () => {
    if (draft.trim() !== saved) setSaved(draft.trim());
  };
  return (
    <Input
      value={draft}
      aria-label={copy.monoFont}
      placeholder={copy.monoFontPlaceholder}
      spellCheck={false}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
      }}
      className='w-56'
    />
  );
}

function AppearancePage() {
  const copy = COPY.settings.appearance;
  const [scale, setScale] = useSetting('uiScale');
  const [density, setDensity] = useSetting('density');
  const [motion, setMotion] = useSetting('reduceMotion');
  const [uiFont, setUiFont] = useSetting('uiFont');
  const [dateFormat, setDateFormat] = useSetting('dateFormat');
  const [timeFormat, setTimeFormat] = useSetting('timeFormat');
  const [spellcheck, setSpellcheck] = useSetting('spellcheck');
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup title={copy.displayGroup}>
        <SettingsRow settingId='ui-scale' title={copy.scale} hint={copy.scaleHint}>
          <SelectField
            aria-label={copy.scale}
            value={scale}
            onValueChange={setScale}
            options={SCALES.map((value) => ({ value, label: copy.scaleValue(value) }))}
          />
        </SettingsRow>
        <SettingsRow settingId='density' title={copy.density} hint={copy.densityHint}>
          <SelectField
            aria-label={copy.density}
            value={density}
            onValueChange={setDensity}
            options={(['comfortable', 'compact'] as const).map((value) => ({
              value,
              label: copy.densities[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='reduce-motion' title={copy.motion} hint={copy.motionHint}>
          <SelectField
            aria-label={copy.motion}
            value={motion}
            onValueChange={setMotion}
            options={(['system', 'on', 'off'] as const).map((value) => ({
              value,
              label: copy.motions[value]
            }))}
          />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={copy.fontsGroup}>
        <SettingsRow settingId='ui-font' title={copy.uiFont} hint={copy.uiFontHint}>
          <SelectField
            aria-label={copy.uiFont}
            value={uiFont}
            onValueChange={setUiFont}
            options={(['geist', 'system'] as const).map((value) => ({
              value,
              label: copy.uiFonts[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='mono-font' title={copy.monoFont} hint={copy.monoFontHint}>
          <MonoFontInput />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={copy.datesGroup}>
        <SettingsRow settingId='date-format' title={copy.dateFormat} hint={copy.dateFormatHint}>
          <SelectField
            aria-label={copy.dateFormat}
            value={dateFormat}
            onValueChange={setDateFormat}
            options={(['relative', 'absolute', 'both'] as const).map((value) => ({
              value,
              label: copy.dateFormats[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='time-format' title={copy.timeFormat} hint={copy.timeFormatHint}>
          <SelectField
            aria-label={copy.timeFormat}
            value={timeFormat}
            onValueChange={setTimeFormat}
            options={(['auto', '12', '24'] as const).map((value) => ({
              value,
              label: copy.timeFormats[value]
            }))}
          />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={copy.writingGroup}>
        <SettingsRow settingId='spellcheck' title={copy.spellcheck} hint={copy.spellcheckHint}>
          <Toggle checked={spellcheck} onChange={setSpellcheck} label={copy.spellcheck} />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  );
}
