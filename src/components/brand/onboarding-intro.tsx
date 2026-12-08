import { useCallback, useEffect, useRef } from 'react';

import { Button } from '@/components/ui/button';

import { COPY } from '@/constants';

import type { AsciiControl } from './ascii-field';
import { createPass, fitCanvas, getContext } from './gl';

// The first-run intro, ported from design/onboarding-intro.html. Every beat is a pure function of
// the clock `t`, so a frame is the same however the clock got there.
const DURATION = 5.9;
const TAU = Math.PI * 2;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const lerp = (a: number, b: number, x: number) => a + (b - a) * x;
const outCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const inCubic = (x: number) => x * x * x;
const inOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const outExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const outBack = (x: number, s = 1.70158) =>
  1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
const bell = (x: number) => Math.sin(Math.PI * clamp(x));

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Monochrome ramp from the app tokens: dim grey, muted foreground, foreground.
const STOPS = [
  [77, 76, 73],
  [168, 166, 160],
  [242, 241, 238]
] as const;
function pal(x: number): [number, number, number] {
  const v = clamp(x);
  const [a, b, k] =
    v < 0.62 ? [STOPS[0], STOPS[1], v / 0.62] : [STOPS[1], STOPS[2], (v - 0.62) / 0.38];
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}
const rgba = (c: readonly number[], a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

const GLSL_PAL = `
vec3 pal(float x){
  x = clamp(x, 0.0, 1.0);
  vec3 a = vec3(0.30, 0.298, 0.286), b = vec3(0.659, 0.651, 0.627), c = vec3(0.949, 0.945, 0.933);
  return x < 0.62 ? mix(a, b, x / 0.62) : mix(b, c, (x - 0.62) / 0.38);
}`;

// The window's light: an edge glow, wings of flame, a shockwave and blurred arcs.
const AURA = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec2 uMark;
uniform float uTime;
uniform float uGlow, uBands, uFlare, uShock, uFlash, uWash;
out vec4 o;
${GLSL_PAL}
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; } return v; }

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  vec2 p = (gl_FragCoord.xy - uMark) / uRes.y;
  vec2 q = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float t = uTime;
  float rc = length(p);
  vec3 add = vec3(0.0);

  float n = fbm(vec2(uv.x * asp, uv.y) * 2.6 + vec2(t * 0.12, -t * 0.09));
  float hue = clamp(0.5 + 0.5 * (uv.x - 0.5) - 0.5 * (uv.y - 0.5) + 0.25 * (n - 0.5), 0.0, 1.0);

  float de = min(min(uv.x, 1.0 - uv.x) * asp, min(uv.y, 1.0 - uv.y));
  float edge = exp(-de * (28.0 - 12.0 * n));
  add += pal(0.55 + 0.45 * n) * edge * uGlow * 0.8;
  add += pal(hue) * uGlow * uWash * 0.06 * smoothstep(0.55, 1.0, rc);

  if (uFlare > 0.0 && uFlare < 1.0){
    float e = uFlare;
    float env = smoothstep(0.0, 0.12, e) * (1.0 - smoothstep(0.45, 1.0, e));
    vec2 dirs[3] = vec2[3](normalize(vec2(-1.0, 0.55)), normalize(vec2(1.0, 0.55)), vec2(0.0, -1.0));
    for (int i = 0; i < 3; i++){
      vec2 dir = dirs[i];
      float reach = i == 2 ? 0.55 : 1.0;
      vec2 c = dir * (0.05 + 0.42 * reach * e);
      vec2 d = p - c;
      float rad = (0.09 + 0.16 * e) * (i == 2 ? 0.7 : 1.0);
      float ring = exp(-pow((length(d) - rad) * 10.0, 2.0));
      float facing = smoothstep(-0.35, 0.85, dot(normalize(d + 1e-4), dir));
      float fl = fbm(d * 6.5 - dir * t * 2.2 + float(i) * 7.0);
      float flame = ring * facing * smoothstep(0.32, 0.78, fl);
      add += pal(0.95 - 0.55 * fl + 0.2 * e) * flame * env * 1.3;
    }
  }

  if (uBands > 0.0){
    for (int s = 0; s < 2; s++){
      vec2 org = vec2(0.0, s == 0 ? 0.98 : -0.98);
      float r = length(q - org);
      float m = smoothstep(0.62, 0.38, r);
      float wob = 0.03 * sin(atan(q.x - org.x, q.y - org.y) * 5.0 + t * 0.7);
      vec3 col = vec3(0.0);
      for (int k = 0; k < 3; k++){
        float v = 0.5 + 0.5 * sin((r + wob) * 24.0 - t * 2.6 - float(k) * 0.55 + float(s) * 1.3);
        v = smoothstep(0.4, 1.0, v);
        col += pal(float(k) * 0.5) * v;
      }
      add += col * m * 0.3 * uBands;
    }
  }

  add *= 1.0 - 0.75 * uGlow * exp(-rc * rc * 9.0);

  if (uShock > 0.0 && uShock < 1.0){
    float R = 0.04 + 1.2 * (1.0 - pow(1.0 - uShock, 3.0));
    float ring = exp(-pow((rc - R) * 20.0, 2.0)) * pow(1.0 - uShock, 1.4);
    add += mix(vec3(1.0), pal(0.62), 0.45) * ring * 0.9;
  }
  add += pal(0.62) * exp(-rc * 5.0) * uFlash * 1.2 + vec3(1.0) * exp(-rc * 16.0) * uFlash * 0.9;

  vec3 col = vec3(0.047, 0.047, 0.043) + (1.0 - exp(-add * 1.15));
  col += (hash(gl_FragCoord.xy + fract(t) * 91.0) - 0.5) * 0.022;
  o = vec4(col, 1.0);
}`;

// The mark, as in liquid-metal-mark.tsx, but its strokes grow from beads and it can glow hot.
const MARK = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uCa;
uniform float uGH, uGV, uGM, uRad, uHeat;
out vec4 o;
${GLSL_PAL}
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0); return length(pa - ba * h); }
float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float markSdf(vec2 p){
  vec2 m1 = vec2(5.5, 6.25), m2 = vec2(10.5, 12.25);
  float d = sdSeg(p, m1 - vec2(2.5 * uGH, 0.0), m1 + vec2(2.5 * uGH, 0.0));
  d = smin(d, sdSeg(p, m1 - vec2(0.0, 2.5 * uGV), m1 + vec2(0.0, 2.5 * uGV)), 0.55);
  d = smin(d, sdSeg(p, m2 - vec2(2.5 * uGM, 0.0), m2 + vec2(2.5 * uGM, 0.0)), 0.55);
  return d - uRad;
}
float field(vec2 p, float t){
  float a = sin(p.x * 3.5 + t * 0.6 + sin(p.y * 2.7 - t * 0.4) * 1.4);
  float b = sin(p.y * 3.1 - t * 0.5 + sin(p.x * 2.3 + t * 0.7) * 1.2);
  float c = sin((p.x + p.y) * 2.2 + t * 0.35);
  return 0.5 + 0.14 * (a + b + c);
}
vec3 chrome(float v){
  float band = 0.5 + 0.5 * sin(v * 7.0);
  float edge = smoothstep(0.30, 0.62, band);
  float glint = pow(smoothstep(0.78, 1.0, band), 3.0);
  return mix(vec3(0.09, 0.094, 0.10), vec3(0.62, 0.64, 0.68), edge) + glint * 0.55;
}
void main(){
  vec2 frag = gl_FragCoord.xy;
  vec2 g = frag / uRes * 16.0; g.y = 16.0 - g.y;
  float sd = markSdf(g);
  float px = 16.0 / min(uRes.x, uRes.y);
  float alpha = 1.0 - smoothstep(-px, px, sd);
  if (alpha <= 0.0) { o = vec4(0.0); return; }
  vec2 e = vec2(0.02, 0.0);
  vec2 n2 = normalize(vec2(markSdf(g + e.xy) - markSdf(g - e.xy), markSdf(g + e.yx) - markSdf(g - e.yx)) + 1e-5);
  float inside = clamp(-sd, 0.0, 1.0);
  vec3 N = normalize(vec3(n2 * (1.0 - inside) * vec2(1.0, -1.0), 0.35 + inside));
  vec2 p = (frag / uRes - 0.5) * 2.0 * 1.1;
  vec2 off = N.xy * 0.44;
  vec2 fr = N.xy * uCa * 0.012;
  vec3 col = vec3(chrome(field(p + off + fr, uTime)).r, chrome(field(p + off, uTime)).g, chrome(field(p + off - fr, uTime)).b);
  vec3 L = normalize(vec3(-0.45, 0.75, 0.9));
  float diff = clamp(dot(N, L), 0.0, 1.0);
  float spec = pow(clamp(reflect(-L, N).z, 0.0, 1.0), 50.0) * 0.85;
  float rim = (1.0 - smoothstep(0.0, 0.25, inside)) * 0.18;
  vec3 lit = col * (0.62 + 0.5 * diff) + spec + rim;
  lit = mix(lit, lit * 0.5 + pal(0.55 + 0.4 * (g.x + g.y) / 32.0) * (0.8 + spec), uHeat);
  o = vec4(lit * alpha, alpha);
}`;

const rs = seeded(17);
const STREAKS = Array.from({ length: 170 }, () => {
  const dur = 0.32 + rs() * 0.45;
  return {
    ang: rs() * TAU,
    t0: 0.35 + rs() * (1.52 - 0.35 - dur),
    dur,
    far: 0.75 + rs() * 0.55,
    len: 0.08 + rs() * 0.28,
    w: 0.6 + rs() * 1.8,
    hue: rs()
  };
});

const rp = seeded(29);
const GLYPHS = ['+', '−', '·', '±', '+', '−'];
const SPARKS = Array.from({ length: 280 }, () => {
  const pick = rp();
  let ang: number;
  let curl: number;
  if (pick < 0.36) {
    ang = Math.PI + 0.3 + (rp() - 0.5) * 0.9;
    curl = 0.9;
  } else if (pick < 0.72) {
    ang = -0.3 + (rp() - 0.5) * 0.9;
    curl = -0.9;
  } else if (pick < 0.86) {
    ang = Math.PI / 2 + (rp() - 0.5) * 1.1;
    curl = 0;
  } else {
    ang = rp() * TAU;
    curl = (rp() - 0.5) * 0.6;
  }
  return {
    ang,
    curl: curl * (0.4 + rp() * 0.8),
    t0: 1.5 + rp() * 0.22,
    v: 0.25 + rp() * 0.6,
    life: 0.8 + rp() * 1.1,
    g: GLYPHS[(rp() * GLYPHS.length) | 0],
    size: 9 + rp() * 15,
    hue: rp(),
    hot: rp() < 0.18,
    spin: (rp() - 0.5) * 4
  };
});

/** Whether this window can draw the intro. Without WebGL 2 the welcome screen shows at once. */
export function canPlayIntro() {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}

type Props = {
  /** The wave field behind. The intro drives its ripple and tint. */
  control: React.RefObject<AsciiControl | null>;
  /** The welcome screen's centre fade, which the intro brings in near the end. */
  veilRef: React.RefObject<HTMLElement | null>;
  onDone: () => void;
};

/**
 * The intro that plays before the welcome screen: the mark warps in, strikes, and the title
 * appears, then the mark glides into the welcome screen's mark slot and the screen reveals.
 * The screen marks its parts with `data-intro-slot`, `data-intro-in` and `data-intro-mark`.
 * Enter, Escape, Space or the skip button end it at once.
 */
export function OnboardingIntro({ control, veilRef, onDone }: Props) {
  const auraRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const markCanvasRef = useRef<HTMLCanvasElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const tileRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const veilIntroRef = useRef<HTMLDivElement>(null);
  const skipRef = useRef<HTMLDivElement>(null);
  const skipTo = useRef<(() => void) | null>(null);
  const copy = COPY.onboarding.intro;

  useEffect(() => {
    const aura = auraRef.current;
    const fxCanvas = fxRef.current;
    const markCanvas = markCanvasRef.current;
    const markEl = markRef.current;
    const glowEl = glowRef.current;
    const tileEl = tileRef.current;
    const titleEl = titleRef.current;
    const introVeil = veilIntroRef.current;
    const stage = aura?.parentElement;
    if (!aura || !fxCanvas || !markCanvas || !markEl || !glowEl || !tileEl || !titleEl) return;
    if (!introVeil || !stage) return;
    const fx = fxCanvas.getContext('2d');
    const auraGl = aura.getContext('webgl2', { alpha: false, antialias: false });
    const markGl = getContext(markCanvas);
    if (!fx || !auraGl || !markGl) {
      onDone();
      return;
    }
    const auraPass = createPass(auraGl, AURA);
    const markPass = createPass(markGl, MARK);

    const letters = [...titleEl.querySelectorAll<HTMLElement>('[data-ch]')];
    const reveals = [...stage.querySelectorAll<HTMLElement>('[data-intro-in]')];
    const slotEl = stage.querySelector<HTMLElement>('[data-intro-slot]');
    const realMark = stage.querySelector<HTMLElement>('[data-intro-mark]');

    const L = { W: 0, H: 0, ix: 0, iy: 0, fx: 0, fy: 0 };
    const spans = letters.map(() => ({ x: 0, tw: 400 }));
    const measure = () => {
      const sr = stage.getBoundingClientRect();
      L.W = sr.width;
      L.H = sr.height;
      const th = titleEl.offsetHeight;
      const group = 116 + 28 + th;
      L.ix = L.W / 2;
      L.iy = L.H / 2 - group / 2 + 58;
      titleEl.style.top = `${L.iy + 58 + 28}px`;
      const tr = titleEl.getBoundingClientRect();
      letters.forEach((s, i) => {
        spans[i] = { x: s.getBoundingClientRect().left - tr.left, tw: tr.width };
      });
    };
    // The slot is inside a frame that slides in, so read it late, when the frame is at rest.
    const measureSlot = () => {
      if (!slotEl) {
        L.fx = L.ix;
        L.fy = L.iy;
        return;
      }
      const sr = stage.getBoundingClientRect();
      const slot = slotEl.getBoundingClientRect();
      L.fx = slot.left - sr.left + slot.width / 2;
      L.fy = slot.top - sr.top + slot.height / 2;
    };
    measure();
    measureSlot();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);

    let t = -0.4;
    let wall = 0;
    let raf = 0;
    let last = performance.now();
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      control.current = null;
      if (veilRef.current) veilRef.current.style.opacity = '';
      for (const el of reveals) {
        el.style.opacity = '';
        el.style.transform = '';
      }
      if (realMark) realMark.style.opacity = '';
      onDone();
    };
    skipTo.current = finish;

    const render = () => {
      const { W, H } = L;
      if (t > 4.0) measureSlot();
      const move = inOutCubic(seg(t, 4.25, 5.2));
      const mx = lerp(L.ix, L.fx, move);
      const my = lerp(L.iy, L.fy, move);
      const punch = 1 + 0.14 * bell(seg(t, 1.48, 1.85)) - 0.04 * bell(seg(t, 1.3, 1.5));
      markEl.style.transform = `translate(${mx - 58}px, ${my - 58}px) scale(${punch})`;

      const glow = outCubic(seg(t, 0.3, 1.5)) * 0.55 + 0.45 * outExpo(seg(t, 1.48, 1.9));
      const glowOut = 1 - inOutCubic(seg(t, 3.95, 4.9));
      const uGlow = glow * glowOut;
      const uBands = outCubic(seg(t, 1.75, 2.6)) * (1 - inOutCubic(seg(t, 3.85, 4.7)));
      const uShock = seg(t, 1.5, 2.45);
      const uFlash = Math.pow(1 - seg(t, 1.5, 1.95), 2.5) * (t >= 1.5 ? 1 : 0);

      {
        const { width, height, ratio } = fitCanvas(aura, 1);
        auraGl.viewport(0, 0, width, height);
        auraGl.useProgram(auraPass.program);
        auraGl.uniform2f(auraPass.at('uRes'), width, height);
        auraGl.uniform2f(auraPass.at('uMark'), mx * ratio, (H - my) * ratio);
        auraGl.uniform1f(auraPass.at('uTime'), wall);
        auraGl.uniform1f(auraPass.at('uGlow'), uGlow);
        auraGl.uniform1f(auraPass.at('uBands'), uBands);
        auraGl.uniform1f(auraPass.at('uFlare'), 0);
        auraGl.uniform1f(auraPass.at('uShock'), uShock);
        auraGl.uniform1f(auraPass.at('uFlash'), uFlash);
        auraGl.uniform1f(auraPass.at('uWash'), 1);
        auraPass.draw();
      }

      // The wave field ripples on from the mark, tinted, then settles to plain ink.
      control.current = {
        reveal: t < 1.5 ? 0 : lerp(0, 1.7, outCubic(seg(t, 1.5, 3.1))),
        tint: 0.4 * (1 - inOutCubic(seg(t, 4.1, 5.1))),
        cx: L.ix / W,
        cy: L.iy / H
      };

      introVeil.style.setProperty('--vx', `${(L.ix / W) * 100}%`);
      introVeil.style.setProperty('--vy', `${((L.iy + 60) / H) * 100}%`);
      introVeil.style.opacity = (
        outCubic(seg(t, 1.5, 2.1)) *
        (1 - inOutCubic(seg(t, 4.0, 4.9)))
      ).toFixed(3);
      if (veilRef.current) veilRef.current.style.opacity = inOutCubic(seg(t, 4.2, 5.2)).toFixed(3);

      const beads = outBack(seg(t, 0.15, 0.55), 2.5);
      const grow = (a: number) => clamp(outBack(seg(t, a, a + 0.38), 2.0), 0, 1.15);
      const heat =
        t < 1.5 ? 0.35 * outCubic(seg(t, 0.4, 1.5)) : 0.85 * Math.pow(1 - seg(t, 1.5, 2.9), 2);
      {
        const { width, height } = fitCanvas(markCanvas);
        markGl.viewport(0, 0, width, height);
        markGl.clearColor(0, 0, 0, 0);
        markGl.clear(markGl.COLOR_BUFFER_BIT);
        markGl.useProgram(markPass.program);
        markGl.uniform2f(markPass.at('uRes'), width, height);
        markGl.uniform1f(markPass.at('uTime'), wall);
        markGl.uniform1f(markPass.at('uCa'), 3.0);
        markGl.uniform1f(
          markPass.at('uRad'),
          clamp(beads, 0, 1.3) * (1 - 0.15 * bell(seg(t, 1.2, 1.5)))
        );
        markGl.uniform1f(markPass.at('uGH'), grow(1.48));
        markGl.uniform1f(markPass.at('uGV'), grow(1.58));
        markGl.uniform1f(markPass.at('uGM'), grow(1.53));
        markGl.uniform1f(markPass.at('uHeat'), heat);
        markPass.draw();
      }
      const tileIn = outBack(seg(t, 1.5, 2.05), 2.4);
      tileEl.style.opacity = clamp(seg(t, 1.5, 1.75)).toFixed(3);
      tileEl.style.transform = `scale(${lerp(0.5, 1, tileIn)})`;
      tileEl.style.setProperty('--glint', `${lerp(120, -20, inOutCubic(seg(t, 1.9, 2.7)))}%`);
      const g1 = outCubic(seg(t, 0.2, 1.5)) * 0.5 + 0.5 * bell(seg(t, 1.45, 2.3));
      glowEl.style.opacity = (
        Math.max(g1, 0.4 * seg(t, 1.6, 2.0)) *
        (1 - inOutCubic(seg(t, 4.0, 5.0)))
      ).toFixed(3);

      // Hand the mark to the welcome screen's own: a short cross-fade once it has landed.
      const handOff = seg(t, 5.2, 5.6);
      markEl.style.opacity = (1 - handOff).toFixed(3);
      if (realMark) realMark.style.opacity = handOff.toFixed(3);

      // The title: letters rise out of blur, a sheen crosses, then they lift away.
      const sheen = lerp(-0.6, 1.6, inOutCubic(seg(t, 2.25, 3.35)));
      letters.forEach((s, i) => {
        const a = outExpo(seg(t, 1.85 + i * 0.032, 2.45 + i * 0.032));
        const b = inCubic(seg(t, 3.95 + i * 0.014, 4.4 + i * 0.014));
        s.style.opacity = (a * (1 - b)).toFixed(3);
        s.style.transform = `translateY(${((1 - a) * 10 - b * 6).toFixed(2)}px)`;
        s.style.filter = `blur(${((1 - a) * 6 + b * 4).toFixed(2)}px)`;
        const { x, tw } = spans[i];
        const cx = sheen * tw;
        s.style.backgroundImage = `linear-gradient(100deg, #f2f1ee 0px, #f2f1ee ${cx - 60}px, #85837d ${cx - 26}px, #ffffff ${cx}px, #85837d ${cx + 26}px, #f2f1ee ${cx + 60}px, #f2f1ee ${tw}px)`;
        s.style.backgroundSize = `${tw}px 120px`;
        s.style.backgroundPosition = `${-x}px 0`;
      });

      // The welcome screen's blocks, like Reveal in onboarding-step.tsx.
      reveals.forEach((el, i) => {
        const a = outCubic(seg(t, 5.0 + i * 0.13, 5.5 + i * 0.13));
        el.style.opacity = a.toFixed(3);
        el.style.transform = `translateY(${(1 - a) * 14}px)`;
      });

      if (skipRef.current)
        skipRef.current.style.opacity = (seg(t, 0.4, 1.0) * (1 - seg(t, 4.2, 4.8))).toFixed(3);

      // Warp streaks in, glyph sparks out.
      const { width: fw, height: fh, ratio: fr } = fitCanvas(fxCanvas);
      fx.setTransform(fr, 0, 0, fr, 0, 0);
      fx.clearRect(0, 0, fw, fh);
      fx.globalCompositeOperation = 'lighter';
      const R = Math.hypot(W, H) / 2;
      fx.lineCap = 'round';
      for (const s of STREAKS) {
        const p = seg(t, s.t0, s.t0 + s.dur);
        if (p <= 0 || p >= 1) continue;
        const e = p * p;
        const head = lerp(s.far * R, 18, e);
        const tail = head + s.len * R * (0.25 + 1.2 * e);
        const cs = Math.cos(s.ang);
        const sn = Math.sin(s.ang);
        const hx = mx + cs * head;
        const hy = my + sn * head;
        const tx = mx + cs * tail;
        const ty = my + sn * tail;
        const c = pal(s.hue);
        const alpha = Math.min(1, p * 4) * (1 - Math.pow(p, 6));
        const grad = fx.createLinearGradient(hx, hy, tx, ty);
        grad.addColorStop(0, rgba([255, 250, 245], 0.95 * alpha));
        grad.addColorStop(0.25, rgba(c, 0.8 * alpha));
        grad.addColorStop(1, rgba(c, 0));
        fx.strokeStyle = grad;
        fx.lineWidth = s.w * (0.6 + e);
        fx.beginPath();
        fx.moveTo(hx, hy);
        fx.lineTo(tx, ty);
        fx.stroke();
      }
      fx.textAlign = 'center';
      fx.textBaseline = 'middle';
      for (const s of SPARKS) {
        const dt = t - s.t0;
        if (dt <= 0 || dt >= s.life) continue;
        const travel = 1 - Math.exp(-2.6 * dt);
        const dist = s.v * H * travel;
        const a = s.ang + s.curl * travel;
        const x = mx + Math.cos(a) * dist;
        const y = my + Math.sin(a) * dist - 30 * dt * dt;
        const life = dt / s.life;
        const alpha = Math.min(1, dt * 18) * Math.pow(1 - life, 1.6);
        const c = s.hot ? [255, 246, 236] : pal(s.hue * 0.7 + 0.3 * life);
        fx.save();
        fx.translate(x, y);
        fx.rotate(s.spin * dt);
        fx.font = `600 ${(s.size * (1 - 0.5 * life)).toFixed(1)}px "Geist Mono Variable", ui-monospace, monospace`;
        fx.fillStyle = rgba(c, alpha);
        fx.fillText(s.g, 0, 0);
        fx.restore();
      }
      fx.globalCompositeOperation = 'source-over';
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      wall += dt;
      render();
      if (t >= DURATION) finish();
      else raf = requestAnimationFrame(frame);
    };

    // Wait for the fonts, so the letters are measured in the right face.
    let cancelled = false;
    void Promise.all([
      document.fonts.load('600 30px "Geist Variable"'),
      document.fonts.load('11px "Geist Mono Variable"')
    ])
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        measure();
        last = performance.now();
        raf = requestAnimationFrame(frame);
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      skipTo.current = null;
      control.current = null;
      auraPass.dispose();
      markPass.dispose();
      // The canvases leave with this component. Losing the contexts here would break a second
      // mount, because a canvas hands back the same lost context.
    };
  }, [control, veilRef, onDone]);

  const skip = useCallback(() => skipTo.current?.(), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === 'Escape' || event.key === ' ') {
        event.preventDefault();
        skip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [skip]);

  return (
    <>
      <canvas
        ref={auraRef}
        aria-hidden
        className='pointer-events-none absolute inset-0 -z-10 size-full'
      />
      <div
        ref={veilIntroRef}
        aria-hidden
        className='pointer-events-none absolute inset-0 z-0 opacity-0'
        style={{
          background:
            'radial-gradient(ellipse 38% 44% at var(--vx, 50%) var(--vy, 46%), rgba(12,12,11,0.96) 40%, transparent 100%)'
        }}
      />
      <canvas
        ref={fxRef}
        aria-hidden
        className='pointer-events-none absolute inset-0 z-0 size-full'
      />
      <div
        ref={titleRef}
        aria-label={copy.title}
        className='pointer-events-none absolute inset-x-0 z-[2] text-center text-[30px] leading-[1.15] font-semibold tracking-[-0.025em] whitespace-nowrap'
      >
        <span className='block' aria-hidden>
          {[...copy.title].map((char, index) => (
            <span
              key={index}
              data-ch
              className='inline-block bg-no-repeat text-transparent opacity-0 will-change-[transform,filter,opacity]'
              style={{ WebkitBackgroundClip: 'text', backgroundClip: 'text' }}
            >
              {char === ' ' ? ' ' : char}
            </span>
          ))}
        </span>
      </div>
      <div
        ref={markRef}
        aria-hidden
        className='pointer-events-none absolute top-0 left-0 z-[2] size-[116px] will-change-transform'
      >
        <div
          ref={glowRef}
          className='absolute -inset-[46%] rounded-full opacity-0 blur-[18px]'
          style={{
            background:
              'radial-gradient(closest-side, rgba(242,241,238,0.22), rgba(242,241,238,0.08) 55%, transparent 100%)'
          }}
        />
        <div
          ref={tileRef}
          className='absolute inset-0 rounded-[22.5%] opacity-0'
          style={{
            background: 'linear-gradient(#1b1b1a, #0e0e0d)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 18px 22px rgba(0,0,0,0.35)'
          }}
        >
          {/* A glint that crosses the tile once when it lands. */}
          <div
            className='absolute inset-0 rounded-[inherit]'
            style={{
              background:
                'linear-gradient(105deg, transparent 35%, rgba(255,255,255,0.16) 48%, transparent 60%)',
              backgroundSize: '300% 100%',
              backgroundPosition: 'var(--glint, 120%) 0'
            }}
          />
        </div>
        <canvas
          ref={markCanvasRef}
          className='absolute top-1/2 left-1/2 size-[82px] -translate-x-1/2 -translate-y-1/2'
        />
      </div>
      <div ref={skipRef} className='absolute right-4 bottom-4 z-20 opacity-0'>
        <Button variant='ghost' size='sm' onClick={skip}>
          {copy.skip}
        </Button>
      </div>
    </>
  );
}
