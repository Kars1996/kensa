import type { FileDiffContentsLoader } from '@pierre/diffs';

import type { MediaSource } from '@/components/diff/media';
import { commands } from '@/lib/ipc';

/** Give a merge request's pictures, videos and files to the viewer, to show and to save. */
export function mergeRequestMedia(
  instanceId: number,
  projectId: number,
  baseSha: string,
  headSha: string
): MediaSource {
  const revision = (side: 'old' | 'new') => (side === 'old' ? baseSha : headSha);
  const pathOf = (file: { name: string; prevName?: string }, side: 'old' | 'new') =>
    side === 'old' ? (file.prevName ?? file.name) : file.name;
  return {
    load: (file, side) =>
      commands.getMergeRequestImage(instanceId, projectId, revision(side), pathOf(file, side)),
    save: async (file, side, dest) =>
      (await commands.saveMergeRequestMedia(
        instanceId,
        projectId,
        revision(side),
        pathOf(file, side),
        dest
      )) ?? 0,
    revision: (side) => revision(side).slice(0, 7)
  };
}

/** Give a merge request diff both versions of a file, so unchanged lines can expand. */
export function mergeRequestFileLoader(
  instanceId: number,
  projectId: number,
  baseSha: string,
  headSha: string
): FileDiffContentsLoader {
  return async (file) => {
    const oldPath = file.prevName ?? file.name;
    const [before, after] = await Promise.all([
      file.type === 'new' || !baseSha
        ? null
        : commands.getMergeRequestFile(instanceId, projectId, baseSha, oldPath),
      file.type === 'deleted'
        ? null
        : commands.getMergeRequestFile(instanceId, projectId, headSha, file.name)
    ]);
    return {
      oldFile: { name: oldPath, contents: before ?? '' },
      newFile: { name: file.name, contents: after ?? '' }
    };
  };
}
