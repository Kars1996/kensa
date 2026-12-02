import { createFileRoute } from '@tanstack/react-router';

import { PatchView } from '@/components/diff/lazy-patch-view';
import { Segmented } from '@/components/global/segmented';
import { Toggle } from '@/components/global/toggle';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';

import { COPY } from '@/constants';
import { DARK_DIFF_THEMES, LIGHT_DIFF_THEMES } from '@/constants/diff-themes';
import { PREVIEW_PATCH } from '@/constants/preview-patch';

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
  const [commentOrder, setCommentOrder] = useSetting('commentOrder');
  const [replyOrder, setReplyOrder] = useSetting('replyOrder');
  const [collapseResolved, setCollapseResolved] = useSetting('collapseResolved');
  const [systemEvents, setSystemEvents] = useSetting('showSystemEvents');
  const [commentTimes, setCommentTimes] = useSetting('commentTimes');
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
      <div className='overflow-hidden rounded-[14px] bg-inset ring-1 ring-line'>
        <p className='px-4 pt-3 pb-2 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
          {copy.preview}
        </p>
        <PatchView
          patch={PREVIEW_PATCH}
          group='settings-preview'
          diffStyle={diffStyle}
          collapsible={false}
        />
      </div>
      <SettingsGroup title={COPY.settings.groups.look}>
        <SettingsRow settingId='diff-layout' title={copy.layout} hint={copy.layoutHint}>
          <Segmented
            value={diffStyle}
            onChange={setDiffStyle}
            options={options.map((option) => ({ value: option.value, label: option.label }))}
          />
        </SettingsRow>
        <SettingsRow settingId='theme' title={copy.theme} hint={copy.themeHint}>
          <Segmented
            value={theme}
            onChange={setTheme}
            options={(['system', 'dark', 'light'] as const).map((value) => ({
              value,
              label: copy.themes[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow
          settingId='code-theme-dark'
          title={copy.codeThemeDark}
          hint={copy.codeThemeHint}
        >
          <SelectField
            aria-label={copy.codeThemeDark}
            value={darkTheme}
            onValueChange={setDarkTheme}
            options={DARK_DIFF_THEMES.map((item) => ({ value: item.id, label: item.label }))}
          />
        </SettingsRow>
        <SettingsRow settingId='code-theme-light' title={copy.codeThemeLight}>
          <SelectField
            aria-label={copy.codeThemeLight}
            value={lightTheme}
            onValueChange={setLightTheme}
            options={LIGHT_DIFF_THEMES.map((item) => ({ value: item.id, label: item.label }))}
          />
        </SettingsRow>
        <SettingsRow
          settingId='code-theme-background'
          title={copy.themeBackground}
          hint={copy.themeBackgroundHint}
        >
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
        <SettingsRow settingId='font-size' title={copy.fontSize} hint={copy.fontSizeHint}>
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
        <SettingsRow settingId='tab-size' title={copy.tabSize} hint={copy.tabSizeHint}>
          <SelectField
            aria-label={copy.tabSize}
            value={String(tabSize)}
            onValueChange={(value) => setTabSize(Number(value))}
            options={['2', '4', '8'].map((size) => ({ value: size, label: size }))}
          />
        </SettingsRow>
        <SettingsRow settingId='line-numbers' title={copy.lineNumbers} hint={copy.lineNumbersHint}>
          <Toggle checked={lineNumbers} onChange={setLineNumbers} label={copy.lineNumbers} />
        </SettingsRow>
        <SettingsRow settingId='indicators' title={copy.indicators} hint={copy.indicatorsHint}>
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
        <SettingsRow settingId='highlight' title={copy.highlight} hint={copy.highlightHint}>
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
        <SettingsRow settingId='wrap' title={copy.wrap} hint={copy.wrapHint}>
          <Toggle checked={wrap} onChange={setWrap} label={copy.wrap} />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={COPY.settings.groups.reviewing}>
        <SettingsRow settingId='auto-split' title={copy.autoSplit} hint={copy.autoSplitHint}>
          <Toggle checked={autoSplit} onChange={setAutoSplit} label={copy.autoSplit} />
        </SettingsRow>
        <SettingsRow
          settingId='flagged-first'
          title={copy.flaggedFirst}
          hint={copy.flaggedFirstHint}
        >
          <Toggle checked={flaggedFirst} onChange={setFlaggedFirst} label={copy.flaggedFirst} />
        </SettingsRow>
        <SettingsRow
          settingId='collapse-long'
          title={copy.collapseLong}
          hint={copy.collapseLongHint}
        >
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
        <SettingsRow
          settingId='ignore-whitespace'
          title={copy.ignoreSpace}
          hint={copy.ignoreSpaceHint}
        >
          <Toggle checked={ignoreSpace} onChange={setIgnoreSpace} label={copy.ignoreSpace} />
        </SettingsRow>
        <SettingsRow
          settingId='viewed-scroll'
          title={copy.viewedScroll}
          hint={copy.viewedScrollHint}
        >
          <Toggle checked={viewedScroll} onChange={setViewedScroll} label={copy.viewedScroll} />
        </SettingsRow>
        <SettingsRow
          settingId='viewed-policy'
          title={copy.viewedPolicy}
          hint={copy.viewedPolicyHint}
        >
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
        <SettingsRow settingId='open-since' title={copy.openSince} hint={copy.openSinceHint}>
          <Toggle checked={openSince} onChange={setOpenSince} label={copy.openSince} />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={copy.commentsGroup}>
        <SettingsRow
          settingId='comment-order'
          title={copy.commentOrder}
          hint={copy.commentOrderHint}
        >
          <Segmented
            value={commentOrder}
            onChange={setCommentOrder}
            options={[
              { value: 'oldest', label: copy.oldestFirst },
              { value: 'latest', label: copy.latestFirst }
            ]}
          />
        </SettingsRow>
        <SettingsRow settingId='reply-order' title={copy.replyOrder} hint={copy.replyOrderHint}>
          <Segmented
            value={replyOrder}
            onChange={setReplyOrder}
            options={[
              { value: 'oldest', label: copy.oldestFirst },
              { value: 'latest', label: copy.latestFirst }
            ]}
          />
        </SettingsRow>
        <SettingsRow
          settingId='collapse-resolved'
          title={copy.collapseResolved}
          hint={copy.collapseResolvedHint}
        >
          <Toggle
            checked={collapseResolved}
            onChange={setCollapseResolved}
            label={copy.collapseResolved}
          />
        </SettingsRow>
        <SettingsRow
          settingId='system-events'
          title={copy.systemEvents}
          hint={copy.systemEventsHint}
        >
          <Toggle checked={systemEvents} onChange={setSystemEvents} label={copy.systemEvents} />
        </SettingsRow>
        <SettingsRow
          settingId='comment-times'
          title={copy.commentTimes}
          hint={copy.commentTimesHint}
        >
          <SelectField
            aria-label={copy.commentTimes}
            value={commentTimes}
            onValueChange={setCommentTimes}
            options={[
              { value: 'relative', label: copy.timesRelative },
              { value: 'absolute', label: copy.timesAbsolute }
            ]}
          />
        </SettingsRow>
      </SettingsGroup>
    </SettingsPage>
  );
}
