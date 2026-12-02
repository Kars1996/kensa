import { useEffect } from 'react';

import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { useReduceMotion } from '@/hooks/use-reduce-motion';
import { useSetting } from '@/hooks/use-setting';
import { cleanFontFamily, setDatePreferences } from '@/lib/display';

/** Zoom the page. The web view zooms itself in the app. In a browser the page zooms with CSS. */
async function applyZoom(percent: number) {
  const factor = percent / 100;
  if (isTauri()) {
    try {
      await getCurrentWebview().setZoom(factor);
      document.documentElement.style.removeProperty('zoom');
      return;
    } catch {
      /* The web view refused, so the page zooms with CSS instead. */
    }
  }
  document.documentElement.style.zoom = percent === 100 ? '' : String(factor);
}

/**
 * Put the look settings on the page: zoom, density, motion, fonts, spell check and date format.
 * Everything else reads them from the root element, so no screen needs to know about them.
 */
export function useApplyDisplay() {
  const [scale] = useSetting('uiScale');
  const [density] = useSetting('density');
  const [uiFont] = useSetting('uiFont');
  const [monoFont] = useSetting('monoFont');
  const [spellcheck] = useSetting('spellcheck');
  const [dateFormat] = useSetting('dateFormat');
  const [timeFormat] = useSetting('timeFormat');
  const [alwaysOnTop] = useSetting('alwaysOnTop');
  const reduce = useReduceMotion();

  // Plain assignment, so the first draw already reads the chosen format.
  setDatePreferences(dateFormat, timeFormat);

  useEffect(() => {
    void applyZoom(scale);
  }, [scale]);
  useEffect(() => {
    document.documentElement.dataset.density = density;
  }, [density]);
  useEffect(() => {
    document.documentElement.dataset.motion = reduce ? 'reduce' : 'full';
  }, [reduce]);
  useEffect(() => {
    document.documentElement.dataset.uiFont = uiFont;
  }, [uiFont]);
  useEffect(() => {
    const family = cleanFontFamily(monoFont);
    if (family) document.documentElement.style.setProperty('--user-mono', family);
    else document.documentElement.style.removeProperty('--user-mono');
  }, [monoFont]);
  useEffect(() => {
    // Text fields without their own spellcheck attribute inherit this one.
    document.body.setAttribute('spellcheck', String(spellcheck));
  }, [spellcheck]);
  useEffect(() => {
    if (!isTauri()) return;
    void getCurrentWindow()
      .setAlwaysOnTop(alwaysOnTop)
      .catch(() => undefined);
  }, [alwaysOnTop]);
}
