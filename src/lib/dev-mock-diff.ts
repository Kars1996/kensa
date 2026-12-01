import { NOT_HANDLED } from '@/lib/dev-mock-checks';

/**
 * Development only. In the `?fixtures` browser mode, the sample request holds a patch with every
 * kind of file the header line count and the viewers handle: implementation, tests, a lockfile,
 * a generated file, a small `biome.json` whose old side cannot be read (the file that made the
 * renderer throw), a picture and a video. Open `/mr/9001/7777/311/changes?fixtures`.
 */

type Row = readonly [' ' | '+' | '-', string];

// The base commit of the sample request. The head commit is `abc1234`.
const BASE = 'def5678';

const same = (lines: string[]): Row[] => lines.map((line) => [' ', line] as const);

const LIMIT: Row[] = [
  ...same([
    "import { createServer } from 'node:http';",
    '',
    "import { readToken } from './token';",
    '',
    'const WINDOW_MS = 60_000;',
    'const buckets = new Map<string, number[]>();',
    ''
  ]),
  ['-', 'export function allow(token: string) {'],
  ['+', 'export function allow(token: string, limit = 120) {'],
  ['+', '  const now = Date.now();'],
  ['+', '  const hits = (buckets.get(token) ?? []).filter((at) => now - at < WINDOW_MS);'],
  ['+', '  if (hits.length >= limit) return false;'],
  ['+', '  hits.push(now);'],
  ['+', '  buckets.set(token, hits);'],
  ...same(['  return true;', '}', '']),
  ...same(Array.from({ length: 24 }, (_, index) => `// unchanged helper ${index + 1}`)),
  ...same(['', 'export function reset() {']),
  ['-', '  buckets.clear();'],
  ['-', '  console.log("reset");'],
  ['+', '  buckets.clear();'],
  ...same(['}', '', 'createServer((request, response) => {']),
  ['-', '  response.end(String(allow(readToken(request))));'],
  ['+', '  const token = readToken(request);'],
  ['+', '  if (!allow(token)) {'],
  ['+', '    response.statusCode = 429;'],
  ['+', "    response.setHeader('Retry-After', '60');"],
  ['+', '  }'],
  ['+', '  response.end();'],
  ...same(['}).listen(8080);'])
];

const TESTS: Row[] = [
  ['+', "import { describe, expect, it } from 'vitest';"],
  ['+', ''],
  ['+', "import { allow, reset } from './limit';"],
  ['+', ''],
  ['+', "describe('allow', () => {"],
  ['+', '  it.each([1, 2, 3])("lets request %i through", () => {'],
  ['+', '    reset();'],
  ['+', "    expect(allow('a', 3)).toBe(true);"],
  ['+', '  });'],
  ['+', ''],
  ['+', "  it('stops the request over the limit', () => {"],
  ['+', '    reset();'],
  ['+', "    allow('a', 1);"],
  ['+', "    expect(allow('a', 1)).toBe(false);"],
  ['+', '  });'],
  ['+', '});']
];

const LOCK: Row[] = [
  ...same(['lockfileVersion: 9', '', 'packages:', '']),
  ['+', '  limiter@1.4.0:'],
  ['+', '    resolution: {integrity: sha512-sample}'],
  ...same(['', '  zod@3.23.8:'])
];

const GENERATED: Row[] = [
  ...same(['// This file is generated. Do not edit.', '']),
  ...Array.from({ length: 6 }, (_, index) => ['-', `export type Old${index} = string;`] as Row),
  ...Array.from({ length: 14 }, (_, index) => ['+', `export type Api${index} = number;`] as Row),
  ...same([''])
];

const BIOME: Row[] = [
  ...same(['{', '  "linter": {']),
  ['-', '    "enabled": true'],
  ['+', '    "enabled": true,'],
  ['+', '    "rules": { "recommended": true }'],
  ...same(['  }', '}'])
];

/** Text of one side of a file from its rows. */
const side = (rows: Row[], which: 'old' | 'new') =>
  rows
    .filter(([mark]) => mark === ' ' || mark === (which === 'old' ? '-' : '+'))
    .map(([, line]) => line)
    .join('\n') + '\n';

/** A git patch for one file, with three lines of context and the hunks cut from the rows. */
function patchOf(path: string, rows: Row[], kind: 'change' | 'new' = 'change') {
  const out = [`diff --git a/${path} b/${path}`];
  if (kind === 'new') out.push('new file mode 100644');
  out.push('index 1111111..2222222 100644');
  out.push(kind === 'new' ? '--- /dev/null' : `--- a/${path}`, `+++ b/${path}`);
  const changed = rows.flatMap(([mark], index) => (mark === ' ' ? [] : [index]));
  const spans: Array<[number, number]> = [];
  for (const index of changed) {
    const from = Math.max(0, index - 3);
    const to = Math.min(rows.length - 1, index + 3);
    const last = spans[spans.length - 1];
    if (last && from <= last[1] + 1) last[1] = to;
    else spans.push([from, to]);
  }
  for (const [from, to] of spans) {
    const part = rows.slice(from, to + 1);
    const before = rows.slice(0, from).filter(([mark]) => mark !== '+').length;
    const after = rows.slice(0, from).filter(([mark]) => mark !== '-').length;
    const oldCount = part.filter(([mark]) => mark !== '+').length;
    const newCount = part.filter(([mark]) => mark !== '-').length;
    out.push(
      `@@ -${kind === 'new' ? 0 : before + 1},${oldCount} +${after + 1},${newCount} @@`,
      ...part.map(([mark, line]) => `${mark}${line}`)
    );
  }
  return out.join('\n') + '\n';
}

const binary = (path: string) =>
  `diff --git a/${path} b/${path}\nindex 3333333..4444444 100644\nBinary files a/${path} and b/${path} differ\n`;

const PATCH = [
  patchOf('src/server/limit.ts', LIMIT),
  patchOf('src/server/limit.test.ts', TESTS, 'new'),
  patchOf('pnpm-lock.yaml', LOCK),
  patchOf('src/gen/api.generated.ts', GENERATED),
  patchOf('biome.json', BIOME),
  binary('assets/logo.png'),
  binary('assets/demo.webm')
].join('');

const FILES: Record<string, { old: string; new: string }> = {
  'src/server/limit.ts': { old: side(LIMIT, 'old'), new: side(LIMIT, 'new') },
  'pnpm-lock.yaml': { old: side(LOCK, 'old'), new: side(LOCK, 'new') },
  'src/gen/api.generated.ts': { old: side(GENERATED, 'old'), new: side(GENERATED, 'new') },
  'biome.json': { old: side(BIOME, 'old'), new: side(BIOME, 'new') }
};

const svg = (body: string) => `data:image/svg+xml;utf8,${encodeURIComponent(body)}`;
const LOGO_BEFORE = svg(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" rx="24" fill="#6EA8F7"/><text x="160" y="112" font-size="40" text-anchor="middle" fill="#0c0c0b" font-family="sans-serif">Before</text></svg>'
);
const LOGO_AFTER = svg(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><circle cx="160" cy="100" r="96" fill="#5CC98A"/><text x="160" y="112" font-size="40" text-anchor="middle" fill="#0c0c0b" font-family="sans-serif">After</text></svg>'
);

const videos = new Map<string, Promise<string>>();

/** A short real WebM from a canvas, made once per colour, so the player has something to play. */
function sampleVideo(color: string) {
  const known = videos.get(color);
  if (known) return known;
  const made = new Promise<string>((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const context = canvas.getContext('2d');
    if (!context || typeof MediaRecorder === 'undefined') {
      reject(new Error('No recorder'));
      return;
    }
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    recorder.onstop = () => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(new Blob(chunks, { type: 'video/webm' }));
    };
    const started = performance.now();
    const draw = () => {
      const t = (performance.now() - started) / 1000;
      context.fillStyle = color;
      context.fillRect(0, 0, 320, 180);
      context.fillStyle = '#0c0c0b';
      context.beginPath();
      context.arc(40 + ((t * 100) % 240), 90, 24, 0, Math.PI * 2);
      context.fill();
      if (t < 3) requestAnimationFrame(draw);
      else recorder.stop();
    };
    recorder.start();
    draw();
  });
  videos.set(color, made);
  return made;
}

const logged: Array<{ kind: string; command: string; detail: string | null }> = [];
(globalThis as { __uiLog?: typeof logged }).__uiLog = logged;
const saved: Array<{ command: string; args: Record<string, unknown> }> = [];
(globalThis as { __saved?: typeof saved }).__saved = saved;

/** Answers the commands of the sample request's Changes tab. Anything else is not handled. */
export function diffFixtures(command: string, args: Record<string, unknown>): unknown {
  if (command === 'get_merge_request_patch') return PATCH;
  if (command === 'get_merge_request_file') {
    const file = FILES[String(args.path)];
    if (!file) return null;
    // The old side of biome.json cannot be read. This is what made the renderer throw.
    if (args.path === 'biome.json' && args.gitRef === BASE) return null;
    return args.gitRef === BASE ? file.old : file.new;
  }
  if (command === 'get_merge_request_image') {
    const path = String(args.path);
    const before = args.gitRef === BASE;
    if (path.endsWith('.png')) return before ? LOGO_BEFORE : LOGO_AFTER;
    if (path.endsWith('.webm')) return sampleVideo(before ? '#6EA8F7' : '#5CC98A');
    return null;
  }
  // The native Save dialog answers with the suggested name in a sample folder.
  if (command === 'plugin:dialog|save') {
    const options = args.options as { defaultPath?: string } | undefined;
    return `C:/Users/sam/Downloads/${options?.defaultPath ?? 'file'}`;
  }
  if (command === 'save_merge_request_media') {
    saved.push({ command, args });
    return 48_213;
  }
  if (command === 'log_ui_event') {
    logged.push({
      kind: String(args.kind),
      command: String(args.command),
      detail: (args.detail as string | null) ?? null
    });
    return null;
  }
  return NOT_HANDLED;
}
