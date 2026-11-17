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
