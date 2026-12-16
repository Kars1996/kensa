import { COPY } from '@/constants';
import { DARK_DIFF_THEMES, LIGHT_DIFF_THEMES } from '@/constants/diff-themes';

import { toggle, choice } from './helpers';
import type { SettingEntry } from './types';

const diff = COPY.settings.diff;
const sizes = ['11', '12', '12.5', '13', '14', '15', '16'];

export const DIFF_ENTRIES: SettingEntry[] = [
  // Diff and review
  choice(
    'diffStyle',
    [
      { value: 'unified', label: diff.unified },
      { value: 'split', label: diff.split }
    ],
    {
      id: 'diff-layout',
      title: diff.layout,
      hint: diff.layoutHint,
      keywords: ['unified', 'split', 'side by side', 'inline', 'view'],
      page: 'diff'
    }
  ),
  choice(
    'theme',
    (['system', 'dark', 'light'] as const).map((value) => ({ value, label: diff.themes[value] })),
    {
      id: 'theme',
      title: diff.theme,
      hint: diff.themeHint,
      keywords: ['dark mode', 'light mode', 'appearance', 'colour', 'color', 'night'],
      page: 'diff'
    }
  ),
  choice(
    'diffThemeDark',
    DARK_DIFF_THEMES.map((item) => ({ value: item.id, label: item.label })),
    {
      id: 'code-theme-dark',
      title: diff.codeThemeDark,
      hint: diff.codeThemeHint,
      keywords: ['syntax', 'highlight', 'colours', 'code theme', 'dracula', 'nord', 'monokai'],
      page: 'diff'
    }
  ),
  choice(
    'diffThemeLight',
    LIGHT_DIFF_THEMES.map((item) => ({ value: item.id, label: item.label })),
    {
      id: 'code-theme-light',
      title: diff.codeThemeLight,
      keywords: ['syntax', 'highlight', 'colours', 'code theme'],
      page: 'diff'
    }
  ),
  choice(
    'diffThemeBackground',
    [
      { value: 'app', label: diff.backgroundApp },
      { value: 'theme', label: diff.backgroundTheme }
    ],
    {
      id: 'code-theme-background',
      title: diff.themeBackground,
      hint: diff.themeBackgroundHint,
      keywords: ['background', 'code theme', 'colour'],
      page: 'diff'
    }
  ),
  choice(
    'diffFontSize',
    sizes.map((size) => ({ value: Number(size), label: `${size} px` })),
    {
      id: 'font-size',
      title: diff.fontSize,
      hint: diff.fontSizeHint,
      keywords: ['text size', 'zoom', 'bigger', 'smaller', 'code font'],
      page: 'diff'
    }
  ),
  choice(
    'diffTabSize',
    ['2', '4', '8'].map((size) => ({ value: Number(size), label: size })),
    {
      id: 'tab-size',
      title: diff.tabSize,
      hint: diff.tabSizeHint,
      keywords: ['indent', 'tabs', 'spaces', 'width'],
      page: 'diff'
    }
  ),
  toggle('diffLineNumbers', {
    id: 'line-numbers',
    title: diff.lineNumbers,
    hint: diff.lineNumbersHint,
    keywords: ['gutter', 'numbers', 'lines'],
    page: 'diff'
  }),
  choice(
    'diffIndicators',
    (['bars', 'classic', 'none'] as const).map((value) => ({
      value,
      label: diff.indicatorOptions[value]
    })),
    {
      id: 'indicators',
      title: diff.indicators,
      hint: diff.indicatorsHint,
      keywords: ['plus', 'minus', 'bars', 'added', 'removed', 'markers'],
      page: 'diff'
    }
  ),
  choice(
    'diffHighlight',
    (['word-alt', 'word', 'char', 'none'] as const).map((value) => ({
      value,
      label: diff.highlightOptions[value]
    })),
    {
      id: 'highlight',
      title: diff.highlight,
      hint: diff.highlightHint,
      keywords: ['word diff', 'inline changes', 'character', 'emphasis'],
      page: 'diff'
    }
  ),
  toggle('diffWrap', {
    id: 'wrap',
    title: diff.wrap,
    hint: diff.wrapHint,
    keywords: ['word wrap', 'long lines', 'scroll', 'horizontal'],
    page: 'diff'
  }),
  toggle('autoSplit', {
    id: 'auto-split',
    title: diff.autoSplit,
    hint: diff.autoSplitHint,
    keywords: ['wide', 'split', 'side by side', 'responsive'],
    page: 'diff'
  }),
  toggle('flaggedFirst', {
    id: 'flagged-first',
    title: diff.flaggedFirst,
    hint: diff.flaggedFirstHint,
    keywords: ['order', 'sort', 'files', 'risky', 'top'],
    page: 'diff'
  }),
  choice(
    'collapseLong',
    [
      { value: 0, label: diff.never },
      { value: 200, label: diff.overLines(200) },
      { value: 400, label: diff.overLines(400) },
      { value: 800, label: diff.overLines(800) }
    ],
    {
      id: 'collapse-long',
      title: diff.collapseLong,
      hint: diff.collapseLongHint,
      keywords: ['fold', 'large files', 'big diff', 'long'],
      page: 'diff'
    }
  ),
  toggle('ignoreWhitespace', {
    id: 'ignore-whitespace',
    title: diff.ignoreSpace,
    hint: diff.ignoreSpaceHint,
    keywords: ['whitespace', 'spaces', 'blank', 'indent'],
    page: 'diff'
  }),
  toggle('markViewedOnScroll', {
    id: 'viewed-scroll',
    title: diff.viewedScroll,
    hint: diff.viewedScrollHint,
    keywords: ['viewed', 'mark', 'read', 'tick', 'scroll'],
    page: 'diff'
  }),
  choice(
    'viewedPolicy',
    [
      { value: 'unmark', label: diff.viewedUnmark },
      { value: 'keep', label: diff.viewedKeep }
    ],
    {
      id: 'viewed-policy',
      title: diff.viewedPolicy,
      hint: diff.viewedPolicyHint,
      keywords: ['viewed', 'push', 'changed file', 'unmark', 're-review'],
      page: 'diff'
    }
  ),
  toggle('openSinceReview', {
    id: 'open-since',
    title: diff.openSince,
    hint: diff.openSinceHint,
    keywords: ['re-review', 'since last review', 'new changes', 'version'],
    page: 'diff'
  }),
  choice(
    'commentOrder',
    [
      { value: 'oldest', label: diff.oldestFirst },
      { value: 'latest', label: diff.latestFirst }
    ],
    {
      id: 'comment-order',
      title: diff.commentOrder,
      hint: diff.commentOrderHint,
      keywords: ['comments', 'activity', 'newest', 'latest', 'oldest', 'sort', 'order', 'timeline'],
      page: 'diff'
    }
  ),
  choice(
    'replyOrder',
    [
      { value: 'oldest', label: diff.oldestFirst },
      { value: 'latest', label: diff.latestFirst }
    ],
    {
      id: 'reply-order',
      title: diff.replyOrder,
      hint: diff.replyOrderHint,
      keywords: ['replies', 'thread', 'newest', 'latest', 'oldest', 'sort', 'order'],
      page: 'diff'
    }
  ),
  toggle('collapseResolved', {
    id: 'collapse-resolved',
    title: diff.collapseResolved,
    hint: diff.collapseResolvedHint,
    keywords: ['resolved', 'threads', 'fold', 'hide', 'comments'],
    page: 'diff'
  }),
  toggle('showSystemEvents', {
    id: 'system-events',
    title: diff.systemEvents,
    hint: diff.systemEventsHint,
    keywords: ['events', 'pushes', 'label changes', 'activity', 'timeline', 'system notes'],
    page: 'diff'
  }),
  choice(
    'commentTimes',
    [
      { value: 'relative', label: diff.timesRelative },
      { value: 'absolute', label: diff.timesAbsolute }
    ],
    {
      id: 'comment-times',
      title: diff.commentTimes,
      hint: diff.commentTimesHint,
      keywords: ['time', 'timestamp', 'date', 'ago', 'relative', 'absolute', 'comments'],
      page: 'diff'
    }
  )
];
