import type { FileDiffContentsLoader } from '@pierre/diffs';

import type { ImageLoader } from '@/components/diff/image-diff';

import { commands } from './ipc';

type Source = { kind: 'staged' } | { kind: 'unstaged' } | { kind: 'commit'; sha: string };

const REVISIONS = {
  staged: { old: 'HEAD', new: 'INDEX' },
  unstaged: { old: 'INDEX', new: 'WORKTREE' }
} as const;

/** Build the loader that gives a picture's two versions, as data URLs. */
export function imageLoader(repoId: number, source: Source): ImageLoader {
  const revisions =
    source.kind === 'commit' ? { old: `${source.sha}^`, new: source.sha } : REVISIONS[source.kind];
  return (file, side) =>
    side === 'old'
      ? commands.readImageVersion(repoId, revisions.old, file.prevName ?? file.name)
      : commands.readImageVersion(repoId, revisions.new, file.name);
}

/** Build the loader that gives the diff both file versions, so unchanged lines can expand. */
export function fileLoader(repoId: number, source: Source): FileDiffContentsLoader {
  const revisions =
    source.kind === 'commit' ? { old: `${source.sha}^`, new: source.sha } : REVISIONS[source.kind];
  return async (file) => {
    const oldPath = file.prevName ?? file.name;
    const [before, after] = await Promise.all([
      file.type === 'new' ? null : commands.readFileVersion(repoId, revisions.old, oldPath),
      file.type === 'deleted' ? null : commands.readFileVersion(repoId, revisions.new, file.name)
    ]);
    return {
      oldFile: { name: oldPath, contents: before ?? '' },
      newFile: { name: file.name, contents: after ?? '' }
    };
  };
}
