import { useEffect, useRef, useState } from 'react';

import stillUrl from '@/assets/brand/mark-still.png';
import { cn } from '@/lib/utils';

import { createPass, fitCanvas, getContext, useRenderLoop } from './gl';

// The liquid metal is a field of slow bands, bent at the edge of the glyph so the plus and
// the minus read as chrome tubes. The glyph is the ± from mark.svg, as a distance field.
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uCa;
out vec4 fragColor;

float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
// p in glyph units (0..16, y down). Negative inside, stroke radius 1 unit.
float markSdf(vec2 p) {
  float d = sdSeg(p, vec2(3.0, 6.25), vec2(8.0, 6.25));
  d = smin(d, sdSeg(p, vec2(5.5, 3.75), vec2(5.5, 8.75)), 0.55);
  d = smin(d, sdSeg(p, vec2(8.0, 12.25), vec2(13.0, 12.25)), 0.55);
  return d - 1.0;
}

// The moving field: two families of waves that bend each other.
float field(vec2 p, float t) {
  float a = sin(p.x * 3.5 + t * 0.6 + sin(p.y * 2.7 - t * 0.4) * 1.4);
  float b = sin(p.y * 3.1 - t * 0.5 + sin(p.x * 2.3 + t * 0.7) * 1.2);
  float c = sin((p.x + p.y) * 2.2 + t * 0.35);
  return 0.5 + 0.14 * (a + b + c);
}

// Bands of dark and bright, like a chrome surface reflecting a studio.
vec3 chrome(float v) {
  float band = 0.5 + 0.5 * sin(v * 7.0);
  float edge = smoothstep(0.30, 0.62, band);
  float glint = pow(smoothstep(0.78, 1.0, band), 3.0);
  vec3 dark = vec3(0.09, 0.094, 0.10);
  vec3 mid = vec3(0.62, 0.64, 0.68);
  return mix(dark, mid, edge) + glint * 0.55;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 g = frag / uRes * 16.0;
  g.y = 16.0 - g.y;
  float sd = markSdf(g);
  float px = 16.0 / min(uRes.x, uRes.y);
  float alpha = 1.0 - smoothstep(-px, px, sd);
  if (alpha <= 0.0) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 e = vec2(0.02, 0.0);
  vec2 out2 = normalize(vec2(markSdf(g + e.xy) - markSdf(g - e.xy),
                             markSdf(g + e.yx) - markSdf(g - e.yx)));
  float inside = clamp(-sd, 0.0, 1.0);
  vec3 bevelN = normalize(vec3(out2 * (1.0 - inside) * vec2(1.0, -1.0), 0.35 + inside));

  vec2 p = (frag / uRes - 0.5) * 2.0 * 1.1;
  vec2 offset = bevelN.xy * 0.22 * 2.0;
  // The three colours see the field through slightly different bends: the fringe on the rims.
  vec2 fringe = bevelN.xy * uCa * 0.012;
  vec3 color = vec3(
    chrome(field(p + offset + fringe, uTime)).r,
    chrome(field(p + offset, uTime)).g,
    chrome(field(p + offset - fringe, uTime)).b
  );

  vec3 L = normalize(vec3(-0.45, 0.75, 0.9));
  float diff = clamp(dot(bevelN, L), 0.0, 1.0);
  float spec = pow(clamp(reflect(-L, bevelN).z, 0.0, 1.0), 50.0) * 0.85;
  float rim = (1.0 - smoothstep(0.0, 0.25, inside)) * 0.18;
  vec3 lit = color * (0.62 + 0.5 * diff) + spec + rim;
  fragColor = vec4(lit * alpha, alpha);
}`;

type Props = {
  size?: number;
  variant?: 'glyph' | 'tile';
  animated?: boolean;
  className?: string;
};

/**
 * The Kensa mark as liquid metal, drawn by a shader. If WebGL fails, or the user asks for less
 * motion, it shows the still image instead, so there is never an empty box.
 */
export function LiquidMetalMark({
  size = 96,
  variant = 'glyph',
  animated = true,
  className
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const stateRef = useRef<{
    gl: WebGL2RenderingContext;
    pass: ReturnType<typeof createPass>;
  } | null>(null);

  // The glyph inside a tile is 0.71 of the tile's width.
  const glyph = variant === 'tile' ? Math.round(size * 0.71) : size;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const gl = getContext(canvas);
      if (!gl) throw new Error('no webgl');
      stateRef.current = { gl, pass: createPass(gl, FRAGMENT) };
    } catch {
      // Let the effect finish before the still image replaces the canvas.
      queueMicrotask(() => setFailed(true));
    }
    return () => {
      const state = stateRef.current;
      if (state) {
        state.pass.dispose();
        state.gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      stateRef.current = null;
    };
  }, []);

  useRenderLoop((seconds) => {
    const state = stateRef.current;
    const canvas = canvasRef.current;
    if (!state || !canvas) return;
    const { width, height } = fitCanvas(canvas);
    const { gl, pass } = state;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(pass.program);
    gl.uniform2f(pass.at('uRes'), width, height);
    gl.uniform1f(pass.at('uTime'), seconds);
    gl.uniform1f(pass.at('uCa'), glyph < 64 ? 1.5 : 3.0);
    pass.draw();
  }, animated && !failed);

  const mark = failed ? (
    <img src={stillUrl} alt='' width={glyph} height={glyph} draggable={false} />
  ) : (
    <canvas ref={canvasRef} style={{ width: glyph, height: glyph }} aria-hidden />
  );

  if (variant === 'glyph') {
    return <span className={cn('inline-block shrink-0', className)}>{mark}</span>;
  }
  return (
    <span
      className={cn('inline-grid shrink-0 place-items-center', className)}
      style={{
        width: size,
        height: size,
        borderRadius: '22.5%',
        background: 'linear-gradient(#1b1b1a, #0e0e0d)',
        boxShadow: 'inset 0 1px 0 color-mix(in srgb, var(--color-white) 6%, transparent)'
      }}
    >
      {mark}
    </span>
  );
}
