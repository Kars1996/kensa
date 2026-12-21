import { useSetting } from '@/hooks/use-setting';
import { useResolvedTheme } from '@/hooks/use-theme';

import { UNSAFE_CSS, UNSAFE_CSS_LIGHT, UNSAFE_CSS_THEMED } from './patch-view-css';

/** The code theme the user picked for diffs, and the CSS that fits it to the app. */
export function useCodeTheme() {
  const light = useResolvedTheme() === 'light';
  const [darkTheme] = useSetting('diffThemeDark');
  const [lightTheme] = useSetting('diffThemeLight');
  const [background] = useSetting('diffThemeBackground');
  const theme = light ? lightTheme : darkTheme;
  // Pierre themes and the app background keep the design's colours. A theme's own background brings its own.
  const appColours = theme.startsWith('pierre-') || background === 'app';
  const css = appColours ? (light ? UNSAFE_CSS_LIGHT : UNSAFE_CSS) : UNSAFE_CSS_THEMED;
  return { light, theme, appColours, css };
}
