

const GLSL_PAL = `
vec3 pal(float x){
  x = clamp(x, 0.0, 1.0);
  vec3 a = vec3(0.30, 0.298, 0.286), b = vec3(0.659, 0.651, 0.627), c = vec3(0.949, 0.945, 0.933);
  return x < 0.62 ? mix(a, b, x / 0.62) : mix(b, c, (x - 0.62) / 0.38);
}`;

// The window's light: an edge glow, wings of flame, a shockwave and blurred arcs.
export const AURA = `#version 300 es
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
export const MARK = `#version 300 es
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
