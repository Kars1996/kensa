import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';
import { DARK_DIFF_THEMES, LIGHT_DIFF_THEMES } from '@/constants/diff-themes';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/diff')({ component: DiffSettingsPage });

function DiffSettingsPage() {
  const copy = COPY.settings.diff;
  const [diffStyle, setDiffStyle] = useSetting('diffStyle');
  const [wrap, setWrap] = useSetting('diffWrap');
  const [lineNumbers, setLineNumbers] = useSetting('diffLineNumbers');
  const [indicators, setIndicators] = useSetting('diffIndicators');
  const [highlight, setHighlight] = useSetting('diffHighlight');
  const [fontSize, setFontSize] = useSetting('diffFontSize');
  const [flaggedFirst, setFlaggedFirst] = useSetting('flaggedFirst');
  const [collapseLong, setCollapseLong] = useSetting('collapseLong');
  const [autoSplit, setAutoSplit] = useSetting('autoSplit');
  const [openSince, setOpenSince] = useSetting('openSinceReview');
  const [viewedPolicy, setViewedPolicy] = useSetting('viewedPolicy');
  const [viewedScroll, setViewedScroll] = useSetting('markViewedOnScroll');
  const [ignoreSpace, setIgnoreSpace] = useSetting('ignoreWhitespace');
  const [tabSize, setTabSize] = useSetting('diffTabSize');
  const [theme, setTheme] = useSetting('theme');
  const [darkTheme, setDarkTheme] = useSetting('diffThemeDark');
  const [lightTheme, setLightTheme] = useSetting('diffThemeLight');
  const [background, setBackground] = useSetting('diffThemeBackground');
  const options = [
    { value: 'unified', label: copy.unified },
    { value: 'split', label: copy.split }
  ] as const;
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup>
        <SettingsRow title={copy.layout} hint={copy.layoutHint}>
          <div className='inline-flex gap-0.5 rounded-[10px] bg-inset p-[3px] ring-1 ring-white/7'>
            {options.map((option) => (
              <button
                key={option.value}
                type='button'
                onClick={() => setDiffStyle(option.value)}
                className={cn(
                  'h-[26px] rounded-[7px] px-3 text-[12.5px] font-medium text-foreground-muted transition-colors hover:text-foreground',
                  diffStyle === option.value &&
                    'bg-secondary text-foreground shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </SettingsRow>
        <SettingsRow title={copy.theme} hint={copy.themeHint}>
          <div className='inline-flex gap-0.5 rounded-[10px] bg-inset p-[3px] ring-1 ring-white/7'>
            {(['system', 'dark', 'light'] as const).map((value) => (
              <button
                key={value}
                type='button'
                onClick={() => setTheme(value)}
                className={cn(
                  'h-[26px] rounded-[7px] px-3 text-[12.5px] font-medium text-foreground-muted transition-colors hover:text-foreground',
                  theme === value &&
                    'bg-secondary text-foreground shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
                )}
              >
                {copy.themes[value]}
              </button>
            ))}
          </div>
        </SettingsRow>
        <SettingsRow title={copy.codeThemeDark} hint={copy.codeThemeHint}>
          <SelectField
            aria-label={copy.codeThemeDark}
            value={darkTheme}
            onValueChange={setDarkTheme}
            options={DARK_DIFF_THEMES.map((item) => ({ value: item.id, label: item.label }))}
          />
        </SettingsRow>
        <SettingsRow title={copy.codeThemeLight}>
          <SelectField
            aria-label={copy.codeThemeLight}
            value={lightTheme}
            onValueChange={setLightTheme}
            options={LIGHT_DIFF_THEMES.map((item) => ({ value: item.id, label: item.label }))}
          />
        </SettingsRow>
        <SettingsRow title={copy.themeBackground} hint={copy.themeBackgroundHint}>
          <SelectField
            aria-label={copy.themeBackground}
            value={background}
            onValueChange={setBackground}
            options={[
              { value: 'app', label: copy.backgroundApp },
              { value: 'theme', label: copy.backgroundTheme }
            ]}
          />
        </SettingsRow>
        <SettingsRow title={copy.fontSize} hint={copy.fontSizeHint}>
          <SelectField
            aria-label={copy.fontSize}
            value={String(fontSize)}
            onValueChange={(value) => setFontSize(Number(value))}
            options={['11', '12', '12.5', '13', '14', '15', '16'].map((size) => ({
              value: size,
              label: `${size} px`
            }))}
          />
        </SettingsRow>
        <SettingsRow title={copy.tabSize} hint={copy.tabSizeHint}>
          <SelectField
            aria-label={copy.tabSize}
            value={String(tabSize)}
            onValueChange={(value) => setTabSize(Number(value))}
            options={['2', '4', '8'].map((size) => ({ value: size, label: size }))}
          />
        </SettingsRow>
        <SettingsRow title={copy.lineNumbers} hint={copy.lineNumbersHint}>
          <Toggle checked={lineNumbers} onChange={setLineNumbers} label={copy.lineNumbers} />
        </SettingsRow>
        <SettingsRow title={copy.indicators} hint={copy.indicatorsHint}>
          <SelectField
            aria-label={copy.indicators}
            value={indicators}
            onValueChange={setIndicators}
            options={(['bars', 'classic', 'none'] as const).map((id) => ({
              value: id,
              label: copy.indicatorOptions[id]
            }))}
          />
        </SettingsRow>
        <SettingsRow title={copy.highlight} hint={copy.highlightHint}>
          <SelectField
            aria-label={copy.highlight}
            value={highlight}
            onValueChange={setHighlight}
            options={(['word-alt', 'word', 'char', 'none'] as const).map((id) => ({
              value: id,
              label: copy.highlightOptions[id]
            }))}
          />
        </SettingsRow>
        <SettingsRow title={copy.wrap} hint={copy.wrapHint}>
          <Toggle checked={wrap} onChange={setWrap} label={copy.wrap} />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow title={copy.autoSplit} hint={copy.autoSplitHint}>
          <Toggle checked={autoSplit} onChange={setAutoSplit} label={copy.autoSplit} />
        </SettingsRow>
        <SettingsRow title={copy.flaggedFirst} hint={copy.flaggedFirstHint}>
          <Toggle checked={flaggedFirst} onChange={setFlaggedFirst} label={copy.flaggedFirst} />
        </SettingsRow>
        <SettingsRow title={copy.collapseLong} hint={copy.collapseLongHint}>
          <SelectField
            aria-label={copy.collapseLong}
            value={String(collapseLong)}
            onValueChange={(value) => setCollapseLong(Number(value))}
            options={[
              { value: '0', label: copy.never },
              { value: '200', label: copy.overLines(200) },
              { value: '400', label: copy.overLines(400) },
              { value: '800', label: copy.overLines(800) }
            ]}
          />
        </SettingsRow>
        <SettingsRow title={copy.ignoreSpace} hint={copy.ignoreSpaceHint}>
          <Toggle checked={ignoreSpace} onChange={setIgnoreSpace} label={copy.ignoreSpace} />
        </SettingsRow>
        <SettingsRow title={copy.viewedScroll} hint={copy.viewedScrollHint}>
          <Toggle checked={viewedScroll} onChange={setViewedScroll} label={copy.viewedScroll} />
        </SettingsRow>
        <SettingsRow title={copy.viewedPolicy} hint={copy.viewedPolicyHint}>
          <SelectField
            aria-label={copy.viewedPolicy}
            value={viewedPolicy}
            onValueChange={setViewedPolicy}
            options={[
              { value: 'unmark', label: copy.viewedUnmark },
              { value: 'keep', label: copy.viewedKeep }
            ]}
          />
        </SettingsRow>
        <SettingsRow title={copy.openSince} hint={copy.openSinceHint}>
          <Toggle checked={openSince} onChange={setOpenSince} label={copy.openSince} />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  );
}
