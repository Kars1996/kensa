import { useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

import { createPass, fitCanvas, getContext, useRenderLoop } from './gl';

// Code-shaped text that drifts in waves. The glyphs are drawn by a shader from a small atlas,
// and the wave is a continuous function of time, so it moves at the display's frame rate
// instead of stepping through a list of frames.
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec2 uCell;      // one cell, in device pixels
uniform vec2 uGrid;      // columns and rows
uniform float uPhase;    // radians, grows with time
uniform float uStrength; // 0..1, for fades in and out
uniform vec3 uInk;
uniform sampler2D uMask;
uniform sampler2D uAtlas;
out vec4 fragColor;

const float PI = 3.14159265;

void main() {
  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 cell = floor(frag / uCell);
  vec2 local = fract(frag / uCell);
  if (cell.x >= uGrid.x || cell.y >= uGrid.y) { fragColor = vec4(0.0); return; }

  float inCode = texture(uMask, (cell + 0.5) / uGrid).r;
  if (inCode < 0.5) { fragColor = vec4(0.0); return; }

  float x = (cell.x + 0.5) / uGrid.x;
  float y = (cell.y + 0.5) / uGrid.y;
  float ux = x * 1.6;
  float uy2 = y + 0.05 * sin(8.0 * ux - uPhase);
  float f = 0.5 + 0.5 * sin(5.0 * (ux + uy2 + cos(3.0 * ux + 5.0 * uy2)) - uPhase
            + sin(14.0 * (ux + uy2) - 2.0 * uPhase));
  float vignette = clamp(1.6 * pow(sin(PI * x), 0.6) * pow(sin(PI * y), 0.4), 0.0, 1.0);
  f *= vignette;

  // How much of each glyph. The weights cross-fade, so a cell changes smoothly.
  float plus = smoothstep(0.66, 0.78, f);
  float minus = smoothstep(0.36, 0.48, f) * (1.0 - plus);
  float dot_ = smoothstep(0.12, 0.24, f) * (1.0 - smoothstep(0.36, 0.48, f));

  float third = 1.0 / 3.0;
  float gPlus = texture(uAtlas, vec2(local.x * third, local.y)).a;
  float gMinus = texture(uAtlas, vec2(third + local.x * third, local.y)).a;
  float gDot = texture(uAtlas, vec2(2.0 * third + local.x * third, local.y)).a;

  float alpha = (plus * 0.56 * gPlus + minus * 0.28 * gMinus + dot_ * 0.13 * gDot) * uStrength;
  fragColor = vec4(uInk * alpha, alpha);
}`;

const FONT = '11px "Geist Mono Variable", ui-monospace, monospace';
const LINE = 14;

/** A small seeded generator, so the layout is the same on every resize and every start. */
function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rows of code-shaped runs: an indent, a length, a gap, over and over. 1 inside a run. */
function buildMask(cols: number, rows: number) {
  const random = seeded(0x4b3a5a);
  const data = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row += 1) {
    let col = Math.floor(random() * 9);
    while (col < cols) {
      const length = 14 + Math.floor(random() * 45);
      for (let at = col; at < Math.min(cols, col + length); at += 1) data[row * cols + at] = 255;
      col += length + 6 + Math.floor(random() * 21);
    }
  }
  return data;
}

function buildAtlas(cellWidth: number, cellHeight: number, ratio: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(cellWidth * 3);
  canvas.height = Math.ceil(cellHeight);
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.font = FONT.replace('11px', `${11 * ratio}px`);
  context.fillStyle = '#fff';
  context.textBaseline = 'middle';
  context.textAlign = 'center';
  ['+', '-', '·'].forEach((glyph, index) => {
    context.fillText(glyph, cellWidth * (index + 0.5), cellHeight / 2 + 1);
  });
  return canvas;
}

type Props = {
  variant?: 'hero' | 'faint';
  className?: string;
};

/**
 * The background of onboarding. `hero` is animated and fades toward the edges. `faint` is a
 * still frame behind the form steps. With reduced motion both are still.
 */
export function AsciiField({ variant = 'hero', className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<{
    gl: WebGL2RenderingContext;
    pass: ReturnType<typeof createPass>;
    mask: WebGLTexture;
    atlas: WebGLTexture;
    cols: number;
    rows: number;
    cell: [number, number];
  } | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const startedAt = useRef(0);

  // Build the GL state once the font is in, so the atlas is not drawn in a fallback face.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const setup = async () => {
      try {
        await document.fonts.load(FONT);
        if (cancelled) return;
        const gl = getContext(canvas);
        if (!gl) throw new Error('no webgl');
        const { width, height, ratio } = fitCanvas(canvas);
        const probe = document.createElement('canvas').getContext('2d');
        if (!probe) throw new Error('no 2d');
        probe.font = FONT;
        const cellWidth = probe.measureText('+').width * ratio;
        const cellHeight = LINE * ratio;
        const cols = Math.ceil(width / cellWidth);
        const rows = Math.ceil(height / cellHeight);
        const atlasCanvas = buildAtlas(cellWidth, cellHeight, ratio);
        if (!atlasCanvas) throw new Error('no atlas');

        const mask = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, mask);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.R8,
          cols,
          rows,
          0,
          gl.RED,
          gl.UNSIGNED_BYTE,
          buildMask(cols, rows)
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

        const atlas = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, atlas);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        stateRef.current = {
          gl,
          pass: createPass(gl, FRAGMENT),
          mask: mask as WebGLTexture,
          atlas: atlas as WebGLTexture,
          cols,
          rows,
          cell: [cellWidth, cellHeight]
        };
        startedAt.current = performance.now();
        setReady(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void setup();
    return () => {
      cancelled = true;
      const state = stateRef.current;
      if (state) {
        state.pass.dispose();
        state.gl.deleteTexture(state.mask);
        state.gl.deleteTexture(state.atlas);
        state.gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      stateRef.current = null;
    };
  }, []);

  useRenderLoop(
    (seconds) => {
      const state = stateRef.current;
      const canvas = canvasRef.current;
      if (!state || !canvas) return;
      const { gl, pass } = state;
      const { width, height } = fitCanvas(canvas);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(pass.program);
      // A slow wave: one full cycle every 12 seconds, like the 12 frames of the canvas still.
      const phase = variant === 'hero' ? (seconds * Math.PI * 2) / 12 : 0;
      gl.uniform2f(pass.at('uRes'), width, height);
      gl.uniform2f(pass.at('uCell'), state.cell[0], state.cell[1]);
      gl.uniform2f(pass.at('uGrid'), state.cols, state.rows);
      gl.uniform1f(pass.at('uPhase'), phase);
      gl.uniform1f(pass.at('uStrength'), 1);
      const ink =
        getComputedStyle(canvas).getPropertyValue('--ascii-ink').trim() || '242, 241, 238';
      const [r, g, b] = ink.split(',').map((part) => Number(part) / 255);
      gl.uniform3f(pass.at('uInk'), r, g, b);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, state.mask);
      gl.uniform1i(pass.at('uMask'), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, state.atlas);
      gl.uniform1i(pass.at('uAtlas'), 1);
      pass.draw();
    },
    ready && variant === 'hero'
  );

  // The faint field is one still frame. Draw it once when ready.
  useEffect(() => {
    if (!ready || variant !== 'faint') return;
    const state = stateRef.current;
    const canvas = canvasRef.current;
    if (!state || !canvas) return;
    const { gl, pass } = state;
    const { width, height } = fitCanvas(canvas);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(pass.program);
    gl.uniform2f(pass.at('uRes'), width, height);
    gl.uniform2f(pass.at('uCell'), state.cell[0], state.cell[1]);
    gl.uniform2f(pass.at('uGrid'), state.cols, state.rows);
    gl.uniform1f(pass.at('uPhase'), 0);
    gl.uniform1f(pass.at('uStrength'), 1);
    const ink = getComputedStyle(canvas).getPropertyValue('--ascii-ink').trim() || '242, 241, 238';
    const [r, g, b] = ink.split(',').map((part) => Number(part) / 255);
    gl.uniform3f(pass.at('uInk'), r, g, b);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.mask);
    gl.uniform1i(pass.at('uMask'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, state.atlas);
    gl.uniform1i(pass.at('uAtlas'), 1);
    pass.draw();
  }, [ready, variant]);

  if (failed) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-0 size-full',
        variant === 'hero' && 'kensa-ascii-hero',
        variant === 'faint' && 'kensa-ascii-faint',
        className
      )}
    />
  );
}
