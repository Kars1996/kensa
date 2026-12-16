

// The first-run intro, ported from design/onboarding-intro.html. Every beat is a pure function of
// the clock `t`, so a frame is the same however the clock got there.
export const DURATION = 5.9;

export const TAU = Math.PI * 2;

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

export const lerp = (a: number, b: number, x: number) => a + (b - a) * x;

export const outCubic = (x: number) => 1 - Math.pow(1 - x, 3);

export const inCubic = (x: number) => x * x * x;

export const inOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export const outExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));

export const outBack = (x: number, s = 1.70158) =>
  1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);

export const bell = (x: number) => Math.sin(Math.PI * clamp(x));

// Monochrome ramp from the app tokens: dim grey, muted foreground, foreground.
const STOPS = [
  [77, 76, 73],
  [168, 166, 160],
  [242, 241, 238]
] as const;

export function pal(x: number): [number, number, number] {
  const v = clamp(x);
  const [a, b, k] =
    v < 0.62 ? [STOPS[0], STOPS[1], v / 0.62] : [STOPS[1], STOPS[2], (v - 0.62) / 0.38];
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

export const rgba = (c: readonly number[], a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
