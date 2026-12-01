import { commands } from './ipc';

const logged = new Set<string>();

/** The first line of an error, or the text of anything else that was thrown. */
export function errorText(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return text.split('\n')[0] ?? text;
}

/**
 * Write one line to the dev log when a diff cannot be drawn: the file, the error and the start of
 * the patch. The same file and error are written once. Release builds keep no log.
 */
export function logDiffProblem(name: string, error: unknown, patch?: string) {
  const key = `${name}|${errorText(error)}`;
  if (logged.has(key)) return;
  logged.add(key);
  const detail = `${errorText(error)}\n${(patch ?? '').slice(0, 400)}`;
  void commands.logUiEvent('diff', `Could not draw ${name}`, detail).catch(() => undefined);
}

/**
 * What to paste into an issue. It holds the error, the hunk headers and the counts of lines, and
 * never the text of the code, so a private repo stays private.
 */
export function diffDiagnostic(name: string, error: unknown, patch: string) {
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '(none)';
  const headers = patch.split('\n').filter((line) => line.startsWith('@@ '));
  return [
    `Error: ${errorText(error)}`,
    `File type: ${extension}`,
    `Hunks: ${headers.length}`,
    ...headers.slice(0, 20).map((line) => line.replace(/\r$/, '')),
    `CRLF: ${patch.includes('\r\n')}`,
    `No newline markers: ${(patch.match(/^\\ No newline/gm) ?? []).length}`
  ].join('\n');
}
