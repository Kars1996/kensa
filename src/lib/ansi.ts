/* eslint-disable no-control-regex */

export type AnsiSpan = {
  text: string;
  color?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
};

const ANY_ESCAPE = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007/g;
const SGR = /\u001b\[([0-9;]*)m/g;

// Normal colours first, then the bright ones. Tuned to read on the dark card the panel uses.
const COLORS = [
  '#8a8a86',
  '#f0716b',
  '#6fd08c',
  '#e6c15a',
  '#6aa5f0',
  '#d98ae0',
  '#5fd0d0',
  '#d9d7d1',
  '#b5b5b0',
  '#ff9a94',
  '#93e6ac',
  '#f3d884',
  '#93c0f7',
  '#e8aeee',
  '#8ae6e6',
  '#ffffff'
];

/** The text with every escape sequence removed. */
export function stripAnsi(text: string) {
  return text.replace(ANY_ESCAPE, '');
}

function color256(code: number): string | undefined {
  if (code < 16) return COLORS[code];
  if (code >= 232) {
    const level = 8 + (code - 232) * 10;
    return `rgb(${level},${level},${level})`;
  }
  const index = code - 16;
  const part = (value: number) => (value === 0 ? 0 : 55 + value * 40);
  return `rgb(${part(Math.floor(index / 36))},${part(Math.floor(index / 6) % 6)},${part(index % 6)})`;
}

/** Split one line into styled pieces. Only colour, bold, dim, italic and underline are kept. */
export function parseAnsi(line: string): AnsiSpan[] {
  const spans: AnsiSpan[] = [];
  let style: Omit<AnsiSpan, 'text'> = {};
  let last = 0;
  const push = (text: string) => {
    const clean = text.replace(ANY_ESCAPE, '');
    if (clean) spans.push({ text: clean, ...style });
  };
  for (const match of line.matchAll(SGR)) {
    push(line.slice(last, match.index));
    last = match.index + match[0].length;
    const codes = (match[1] ?? '').split(';').map((part) => Number(part || 0));
    for (let index = 0; index < codes.length; index += 1) {
      const code = codes[index] ?? 0;
      if (code === 0) style = {};
      else if (code === 1) style = { ...style, bold: true };
      else if (code === 2) style = { ...style, dim: true };
      else if (code === 3) style = { ...style, italic: true };
      else if (code === 4) style = { ...style, underline: true };
      else if (code === 22) style = { ...style, bold: false, dim: false };
      else if (code === 39) style = { ...style, color: undefined };
      else if (code >= 30 && code <= 37) style = { ...style, color: COLORS[code - 30] };
      else if (code >= 90 && code <= 97) style = { ...style, color: COLORS[code - 90 + 8] };
      else if (code === 38 || code === 48) {
        const mode = codes[index + 1];
        const apply = (value: string | undefined) => {
          if (code === 38) style = { ...style, color: value };
        };
        if (mode === 5) {
          apply(color256(codes[index + 2] ?? 0));
          index += 2;
        } else if (mode === 2) {
          apply(`rgb(${codes[index + 2] ?? 0},${codes[index + 3] ?? 0},${codes[index + 4] ?? 0})`);
          index += 4;
        }
      }
    }
  }
  push(line.slice(last));
  return spans;
}
