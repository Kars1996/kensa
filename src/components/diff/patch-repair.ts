// No runtime imports, so a Node script can load this file and test it.
import type { FileDiffMetadata } from '@pierre/diffs';

const MARKER = '\\';

/** The text of a line without its line ending. */
const bare = (line: string) => line.replace(/\r?\n?$/, '');

/** `true` for a line that starts like a body line of a hunk. */
const hasPrefix = (line: string) => /^[ +\-\\]/.test(line);

/**
 * Make a git patch safe to draw. The renderer throws on two shapes that tools produce:
 * a `\ No newline at end of file` marker in the wrong place, and a context line that lost its
 * leading space. A marker is right only after the last line of a side: at the end of a hunk, or
 * after a removed line when added lines follow. Any other marker is dropped. A context line
 * without its space gets the space back. A patch that was already right comes back unchanged.
 */
export function repairPatch(patch: string): string {
  if (!patch.includes('@@')) return patch;
  const lines = patch.split('\n');
  const out: string[] = [];
  let inHunk = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (line.startsWith('diff --git ')) {
      inHunk = false;
      out.push(line);
      continue;
    }
    if (line.startsWith('@@ ')) {
      inHunk = true;
      out.push(line);
      continue;
    }
    if (!inHunk) {
      out.push(line);
      continue;
    }
    const isMarker = line.startsWith(MARKER);
    const isBlank = bare(line) === '';
    if (!isMarker && !isBlank) {
      out.push(line);
      continue;
    }
    // The lines the parser reads as part of this hunk after this one. It skips text with no
    // prefix. Only a marker needs all of them, so the scan stops early for a blank line.
    const rest: string[] = [];
    for (let ahead = index + 1; ahead < lines.length; ahead += 1) {
      const candidate = lines[ahead] ?? '';
      if (candidate.startsWith('@@ ') || candidate.startsWith('diff --git ')) break;
      if (hasPrefix(candidate) && !candidate.startsWith(MARKER)) {
        rest.push(candidate);
        if (!isMarker) break;
      }
    }
    if (isMarker) {
      const previous = out[out.length - 1] ?? '';
      const valid =
        !previous.startsWith('@@') &&
        !previous.startsWith(MARKER) &&
        (rest.length === 0 ||
          (previous.startsWith('-') && rest.every((later) => later.startsWith('+'))));
      if (valid) out.push(line);
      continue;
    }
    // An empty last line is the end of the patch text, not an empty context line.
    const inside = index < lines.length - 1 && rest.length > 0;
    out.push(inside ? (line.endsWith('\r') ? ' \r' : ' ') : line);
  }
  return recount(out).join('\n');
}

const HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/;

/** Write the line counts of each hunk header from the lines under it, so they always agree. */
function recount(lines: string[]): string[] {
  const out = [...lines];
  for (let index = 0; index < out.length; index += 1) {
    const match = HEADER.exec(bare(out[index] ?? ''));
    if (!match) continue;
    let oldCount = 0;
    let newCount = 0;
    for (let at = index + 1; at < out.length; at += 1) {
      const line = out[at] ?? '';
      if (line.startsWith('@@ ') || line.startsWith('diff --git ')) break;
      if (line.startsWith(' ')) {
        oldCount += 1;
        newCount += 1;
      } else if (line.startsWith('-')) oldCount += 1;
      else if (line.startsWith('+')) newCount += 1;
    }
    const eol = (out[index] ?? '').endsWith('\r') ? '\r' : '';
    const header = `@@ -${match[1]},${oldCount} +${match[2]},${newCount} @@${match[3]}${eol}`;
    if (header !== out[index]) out[index] = header;
  }
  return out;
}

const squash = (text: string) => text.replace(/\s+/g, '');

type Loaded = { oldFile: { contents: string } | null; newFile: { contents: string } };

const linesOf = (contents: string) => (contents === '' ? [] : contents.split(/\r?\n/));

/**
 * `true` when two full files fit the hunks of a patch. The renderer throws when it reads a line
 * that is not in the file, which happens when the old side was read at the wrong commit or a file
 * could not be read. Lines compare without whitespace, so the whitespace-ignoring view still fits.
 */
export function hydrationFits(file: FileDiffMetadata, files: Loaded): boolean {
  // A pure rename has no old file, and its old side is the new file.
  const before = linesOf((files.oldFile ?? files.newFile).contents);
  const after = linesOf(files.newFile.contents);
  if (file.hunks.length > 0 && (before.length === 0 || after.length === 0)) return false;
  for (const hunk of file.hunks) {
    for (const content of hunk.hunkContent) {
      const additionStart =
        hunk.additionStart - 1 + (content.additionLineIndex - hunk.additionLineIndex);
      const deletionStart =
        hunk.deletionStart - 1 + (content.deletionLineIndex - hunk.deletionLineIndex);
      const sides: Array<{
        full: string[];
        partial: string[];
        at: number;
        from: number;
        n: number;
      }> =
        content.type === 'context'
          ? [
              {
                full: after,
                partial: file.additionLines,
                at: additionStart,
                from: content.additionLineIndex,
                n: content.lines
              },
              {
                full: before,
                partial: file.deletionLines,
                at: deletionStart,
                from: content.deletionLineIndex,
                n: content.lines
              }
            ]
          : [
              {
                full: after,
                partial: file.additionLines,
                at: additionStart,
                from: content.additionLineIndex,
                n: content.additions
              },
              {
                full: before,
                partial: file.deletionLines,
                at: deletionStart,
                from: content.deletionLineIndex,
                n: content.deletions
              }
            ];
      for (const { full, partial, at, from, n } of sides) {
        for (let offset = 0; offset < n; offset += 1) {
          const line = full[at + offset];
          if (line === undefined) return false;
          if (squash(line) !== squash(bare(partial[from + offset] ?? ''))) return false;
        }
      }
    }
  }
  return true;
}
