import { useMemo } from 'react';

import { processPatch } from '@pierre/diffs';
import type { FileDiffMetadata } from '@pierre/diffs';

import { logDiffProblem } from '@/lib/diff-report';

import { repairPatch } from './patch-repair';

/**
 * The changed files of a patch, for code that is not a component. The patch is repaired first,
 * so a marker or a count that a tool got wrong does not stop a file from drawing. A patch that
 * still cannot be read gives no files and one line in the dev log.
 */
export function patchFilesOf(patch: string | undefined) {
  if (!patch) return [];
  try {
    return processPatch(repairPatch(patch)).files;
  } catch (error) {
    logDiffProblem('(patch)', error, patch);
    return [];
  }
}

/** Read a unified git patch into its changed files. */
export function usePatchFiles(patch: string | undefined) {
  return useMemo(() => patchFilesOf(patch), [patch]);
}

/** The part of a patch that belongs to one file, as written. */
export function patchOfFile(patch: string, path: string) {
  return patch.split(/^(?=diff --git )/m).find((part) => {
    if (!part.startsWith('diff --git ')) return false;
    const end = part.indexOf('\n');
    const header = (end === -1 ? part : part.slice(0, end)).replace(/\r$/, '');
    return header.slice(header.lastIndexOf(' b/') + 3) === path;
  });
}

/**
 * The patch with whitespace-only changes turned into plain lines. A removed line and the added
 * line that follows it count as the same when they differ only in spaces, tabs or indentation.
 * The hunk counts stay right, because each pair becomes one unchanged line.
 */
export function ignoreWhitespaceChanges(patch: string) {
  const strip = (text: string) => text.replace(/\s+/g, '');
  const lines = patch.split('\n');
  const out: string[] = [];
  let inHunk = false;
  for (let index = 0; index < lines.length;) {
    const line = lines[index] ?? '';
    if (line.startsWith('diff --git ')) inHunk = false;
    else if (line.startsWith('@@')) inHunk = true;
    if (!inHunk || !line.startsWith('-')) {
      out.push(line);
      index += 1;
      continue;
    }
    let minusEnd = index;
    while (minusEnd < lines.length && (lines[minusEnd] ?? '').startsWith('-')) minusEnd += 1;
    let plusEnd = minusEnd;
    while (plusEnd < lines.length && (lines[plusEnd] ?? '').startsWith('+')) plusEnd += 1;
    const minus = lines.slice(index, minusEnd);
    const plus = lines.slice(minusEnd, plusEnd);
    let paired = 0;
    while (
      paired < minus.length &&
      paired < plus.length &&
      strip((minus[paired] ?? '').slice(1)) === strip((plus[paired] ?? '').slice(1))
    ) {
      paired += 1;
    }
    for (let pair = 0; pair < paired; pair += 1) out.push(` ${(plus[pair] ?? '').slice(1)}`);
    out.push(...minus.slice(paired), ...plus.slice(paired));
    index = plusEnd;
  }
  return out.join('\n');
}

/** The patch with only the files `keep` accepts. */
export function filterPatch(patch: string, keep: (path: string) => boolean) {
  const parts = patch.split(/^(?=diff --git )/m);
  return parts
    .filter((part) => {
      if (!part.startsWith('diff --git ')) return true;
      const end = part.indexOf('\n');
      const header = end === -1 ? part : part.slice(0, end);
      return keep(header.slice(header.lastIndexOf(' b/') + 3));
    })
    .join('');
}

export function fileStats(file: FileDiffMetadata) {
  let added = 0;
  let removed = 0;
  for (const hunk of file.hunks) {
    added += hunk.additionLines;
    removed += hunk.deletionLines;
  }
  return { added, removed };
}

/** A short signature of a file's changes. It differs when the file's own hunks differ. */
export function fileSignature(file: FileDiffMetadata) {
  return file.hunks
    .map(
      (hunk) =>
        `${hunk.additionStart}.${hunk.additionLines}.${hunk.deletionStart}.${hunk.deletionLines}`
    )
    .join('|');
}

export function patchTotals(files: FileDiffMetadata[]) {
  return files.reduce(
    (sum, file) => {
      const stats = fileStats(file);
      return { added: sum.added + stats.added, removed: sum.removed + stats.removed };
    },
    { added: 0, removed: 0 }
  );
}

export function splitPath(path: string) {
  const index = path.lastIndexOf('/');
  return index === -1
    ? { dir: '', name: path }
    : { dir: path.slice(0, index + 1), name: path.slice(index + 1) };
}

/** The element id of a file section, so a list can scroll to it. */
export function fileAnchor(group: string, path: string) {
  return `diff-${group}-${path}`;
}
