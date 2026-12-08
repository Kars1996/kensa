import { useEffect, useRef, useState } from 'react';

import { getCurrentWindow } from '@tauri-apps/api/window';

/** `true` when the user asked the system for less motion. */
export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/**
 * Call `draw(seconds)` on every frame while the window is visible and focused. It stops within a
 * frame of the window hiding or losing focus, and with reduced motion it draws one still frame.
 */
export function useRenderLoop(draw: (seconds: number) => void, active = true) {
  const reduced = usePrefersReducedMotion();
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  });

  useEffect(() => {
    if (!active) return;
    if (reduced) {
      drawRef.current(0);
      return;
    }
    let raf = 0;
    let running = false;
    let focused = true;
    // Time only moves while the loop runs, so a pause does not make the waves jump.
    let elapsed = 0;
    let last = 0;

    const frame = (now: number) => {
      elapsed += (now - last) / 1000;
      last = now;
      drawRef.current(elapsed);
      raf = requestAnimationFrame(frame);
    };
    const sync = () => {
      const shouldRun = !document.hidden && focused;
      if (shouldRun && !running) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      } else if (!shouldRun && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
    };

    document.addEventListener('visibilitychange', sync);
    const onFocus = () => {
      focused = true;
      sync();
    };
    const onBlur = () => {
      focused = false;
      sync();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    // The native window reports minimising and focus more reliably than the page does.
    let unlisten: (() => void) | undefined;
    try {
      void getCurrentWindow()
        .onFocusChanged(({ payload }) => {
          focused = payload;
          sync();
        })
        .then((stop) => {
          unlisten = stop;
        })
        .catch(() => undefined);
    } catch {
      /* not inside the desktop app */
    }
    sync();
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      unlisten?.();
    };
  }, [active, reduced]);
}

export function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('no shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`shader: ${log}`);
  }
  return shader;
}

const VERTEX = `#version 300 es
// One triangle that covers the screen.
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** A program that paints one fragment shader over the whole canvas. */
export function createPass(gl: WebGL2RenderingContext, fragment: string) {
  const program = gl.createProgram();
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const frag = compile(gl, gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(program, vertex);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`link: ${gl.getProgramInfoLog(program)}`);
  }
  const vao = gl.createVertexArray();
  const uniforms = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name));
    return uniforms.get(name) ?? null;
  };
  return {
    program,
    at,
    draw() {
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteProgram(program);
      gl.deleteVertexArray(vao);
    }
  };
}

/** A context for a transparent canvas, or `null` when WebGL is not there. */
export function getContext(canvas: HTMLCanvasElement) {
  return canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    powerPreference: 'low-power'
  });
}

/** Resize the canvas to its box at the device's pixel ratio, capped at `cap`. */
export function fitCanvas(canvas: HTMLCanvasElement, cap = 2) {
  const ratio = Math.min(window.devicePixelRatio || 1, cap);
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return { width, height, ratio };
}
