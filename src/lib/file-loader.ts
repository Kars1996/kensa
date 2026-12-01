import type { FileDiffContentsLoader } from '@pierre/diffs';

import type { MediaSource } from '@/components/diff/media';

import { commands } from './ipc';

type Source = { kind: 'staged' } | { kind: 'unstaged' } | { kind: 'commit'; sha: string };

const REVISIONS = {
  staged: { old: 'HEAD', new: 'INDEX' },
  unstaged: { old: 'INDEX', new: 'WORKTREE' }
} as const;

/** Build the source that gives a file's two versions as data URLs, and saves either one. */
export function mediaSource(repoId: number, source: Source): MediaSource {
  const revisions =
    source.kind === 'commit' ? { old: `${source.sha}^`, new: source.sha } : REVISIONS[source.kind];
  const pathOf = (file: { name: string; prevName?: string }, side: 'old' | 'new') =>
    side === 'old' ? (file.prevName ?? file.name) : file.name;
  return {
    load: (file, side) => commands.readImageVersion(repoId, revisions[side], pathOf(file, side)),
    save: async (file, side, dest) =>
      (await commands.saveLocalMedia(repoId, revisions[side], pathOf(file, side), dest)) ?? 0,
    revision: (side) => {
      const rev = revisions[side];
      return rev.length === 40 || rev.endsWith('^') ? rev.slice(0, 7) : rev.toLowerCase();
    }
  };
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
