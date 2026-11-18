import { useMemo } from 'react';

import { processPatch } from '@pierre/diffs';
import type { FileDiffMetadata } from '@pierre/diffs';

/** Read a unified git patch into its changed files. */
export function usePatchFiles(patch: string | undefined) {
  return useMemo(() => (patch ? processPatch(patch).files : []), [patch]);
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
