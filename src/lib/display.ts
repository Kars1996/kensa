/**
 * How Kensa looks and reads, as far as the person chose: zoom, density, motion, fonts and how a
 * date shows. This file has no imports from the app, so a plain Node script can load it.
 */

export const SCALE_MIN = 90;
export const SCALE_MAX = 125;
export const SCALE_STEP = 5;

/** A zoom in percent, kept in range and on a step. */
export function clampScale(percent: number): number {
  if (!Number.isFinite(percent)) return 100;
  const stepped = Math.round(percent / SCALE_STEP) * SCALE_STEP;
  return Math.min(SCALE_MAX, Math.max(SCALE_MIN, stepped));
}

/** The zoom one step in a direction, or 100 for a reset (direction 0). */
export function stepScale(percent: number, direction: -1 | 0 | 1): number {
  return direction === 0 ? 100 : clampScale(percent + direction * SCALE_STEP);
}

/** The height of a list row in pixels, by the density on the page. Compact rows are 6 px shorter. */
export function listRowHeight(density?: string): number {
  const chosen =
    density ?? (typeof document === 'undefined' ? '' : document.documentElement.dataset.density);
  return chosen === 'compact' ? 30 : 36;
}

/** Whether to cut motion down: `on` always, `off` never, `system` as the operating system asks. */
export function resolveReducedMotion(mode: 'system' | 'on' | 'off', system: boolean): boolean {
  return mode === 'system' ? system : mode === 'on';
}

/** The motion choice as it is on the page right now, for code that runs outside a component. */
export function reducedMotionNow(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset.motion === 'reduce';
}

export type DateFormat = 'relative' | 'absolute' | 'both';
export type TimeFormat = 'auto' | '12' | '24';

let dateFormat: DateFormat = 'relative';
let timeFormat: TimeFormat = 'auto';

/** Set how every date shows. Text that is already on screen changes when it next draws. */
export function setDatePreferences(date: DateFormat, time: TimeFormat) {
  dateFormat = date;
  timeFormat = time;
}

const UNITS: Array<[string, number]> = [
  ['y', 31_536_000],
  ['mo', 2_592_000],
  ['d', 86_400],
  ['h', 3_600],
  ['m', 60]
];

/** Short age such as `2 d` or `5 h`, from Unix seconds. */
export function relativeAge(unixSeconds: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.floor(now / 1000 - unixSeconds));
  for (const [label, size] of UNITS) {
    if (seconds >= size) return `${Math.floor(seconds / size)} ${label}`;
  }
  return 'now';
}

/** A date such as `12 Mar, 14:05`. The year shows when it is not this year. */
export function absoluteDate(
  unixSeconds: number,
  time: TimeFormat = timeFormat,
  now = Date.now()
): string {
  const date = new Date(unixSeconds * 1000);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  const options: Intl.DateTimeFormatOptions = sameYear
    ? { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' };
  if (sameYear && time !== 'auto') options.hour12 = time === '12';
  return date.toLocaleString(undefined, options);
}

/**
 * A moment as the person chose to read it. `wrap` puts words round the relative part, such as
 * "2 d ago", and is not used for an absolute date.
 */
export function formatMoment(
  unixSeconds: number,
  wrap: (relative: string) => string = (relative) => relative,
  now = Date.now()
): string {
  if (dateFormat === 'absolute') return absoluteDate(unixSeconds, timeFormat, now);
  const relative = wrap(relativeAge(unixSeconds, now));
  if (dateFormat === 'both') return `${relative} · ${absoluteDate(unixSeconds, timeFormat, now)}`;
  return relative;
}

export type Appearance = {
  density: 'comfortable' | 'compact';
  reduceMotion: 'system' | 'on' | 'off';
  uiFont: 'geist' | 'system';
  monoFont: string;
  spellcheck: boolean;
};

/** A font family typed by a person, made safe to use as a CSS value, or null when it is empty. */
export function cleanFontFamily(text: string): string | null {
  const names = text
    .split(',')
    .map((name) => name.trim().replace(/^['"]|['"]$/g, ''))
    .filter((name) => /^[\w .-]+$/.test(name));
  if (names.length === 0) return null;
  return names
    .map((name) => (/^(monospace|ui-monospace)$/i.test(name) ? name : `'${name}'`))
    .join(', ');
}
