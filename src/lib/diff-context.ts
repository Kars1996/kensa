export type CodeRow = {
  kind: 'add' | 'del' | 'ctx';
  oldLine: number | null;
  newLine: number | null;
  text: string;
};

/**
 * The lines of a unified diff that end at a commented line, so a thread can show its code.
 * `newLine` picks a line on the new side. Without it, `oldLine` picks a removed line.
 */
export function codeAround(
  patch: string,
  path: string,
  line: { newLine?: number | null; oldLine?: number | null },
  count = 4
): CodeRow[] | null {
  let inFile = false;
  let rows: CodeRow[] = [];
  let oldAt = 0;
  let newAt = 0;
  let oldPath = '';
  const hit = (row: CodeRow) =>
    line.newLine != null
      ? row.newLine === line.newLine && row.kind !== 'del'
      : row.oldLine === line.oldLine && row.kind !== 'add';
  const found = () => {
    const at = rows.findIndex(hit);
    if (at < 0) return null;
    return rows
      .slice(Math.max(0, at - count + 1), at + 1)
      .filter((row) => row.oldLine !== null || row.newLine !== null);
  };
  for (const text of patch.split('\n')) {
    if (text.startsWith('diff --git ')) {
      const result = inFile ? found() : null;
      if (result) return result;
      inFile = false;
      rows = [];
      oldPath = '';
    } else if (text.startsWith('--- ')) {
      oldPath = text.slice(4).replace(/^a\//, '');
    } else if (text.startsWith('+++ ')) {
      const next = text.slice(4).replace(/^b\//, '');
      inFile = (next === '/dev/null' ? oldPath : next) === path;
    } else if (!inFile) {
      continue;
    } else if (text.startsWith('@@')) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text);
      if (!match) continue;
      oldAt = Number(match[1]);
      newAt = Number(match[2]);
      // A new hunk is not next to the last one, so the rows before it are not context.
      rows.push({ kind: 'ctx', oldLine: null, newLine: null, text: '' });
    } else if (text.startsWith('+')) {
      rows.push({ kind: 'add', oldLine: null, newLine: newAt++, text: text.slice(1) });
    } else if (text.startsWith('-')) {
      rows.push({ kind: 'del', oldLine: oldAt++, newLine: null, text: text.slice(1) });
    } else if (text.startsWith(' ')) {
      rows.push({ kind: 'ctx', oldLine: oldAt++, newLine: newAt++, text: text.slice(1) });
    }
  }
  return inFile ? found() : null;
}

/** The new-side line numbers a patch adds to one file. */
export function addedLines(patch: string, path: string): Set<number> {
  const added = new Set<number>();
  let inFile = false;
  let oldPath = '';
  let newAt = 0;
  for (const text of patch.split('\n')) {
    if (text.startsWith('diff --git ')) {
      inFile = false;
    } else if (text.startsWith('--- ')) {
      oldPath = text.slice(4).replace(/^a\//, '');
    } else if (text.startsWith('+++ ')) {
      const next = text.slice(4).replace(/^b\//, '');
      inFile = (next === '/dev/null' ? oldPath : next) === path;
    } else if (!inFile) {
      continue;
    } else if (text.startsWith('@@')) {
      const match = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(text);
      if (match) newAt = Number(match[1]);
    } else if (text.startsWith('+')) {
      added.add(newAt++);
    } else if (text.startsWith(' ')) {
      newAt += 1;
    }
  }
  return added;
}

/** The lines of a file around one line, as diff rows. Lines the patch added are marked as added. */
export function windowRows(text: string, line: number, added: Set<number>, radius = 15): CodeRow[] {
  const lines = text.split('\n');
  const from = Math.max(1, line - radius);
  const to = Math.min(lines.length, line + radius);
  const rows: CodeRow[] = [];
  for (let number = from; number <= to; number += 1) {
    rows.push({
      kind: added.has(number) ? 'add' : 'ctx',
      oldLine: number,
      newLine: number,
      text: lines[number - 1] ?? ''
    });
  }
  return rows;
}

/** Rows as a one-hunk git patch, so the diff renderer can colour them like any other change. */
export function miniPatch(path: string, rows: CodeRow[]): string {
  const first = rows[0];
  const oldStart = first.oldLine ?? first.newLine ?? 1;
  const newStart = first.newLine ?? first.oldLine ?? 1;
  const oldCount = rows.filter((row) => row.kind !== 'add').length;
  const newCount = rows.filter((row) => row.kind !== 'del').length;
  const body = rows
    .map((row) => `${row.kind === 'add' ? '+' : row.kind === 'del' ? '-' : ' '}${row.text}`)
    .join('\n');
  return `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -${oldStart},${oldCount} +${newStart},${newCount} @@\n${body}\n`;
}
