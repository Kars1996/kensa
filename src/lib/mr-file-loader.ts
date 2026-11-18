import type { FileDiffContentsLoader } from '@pierre/diffs';

import type { ImageLoader } from '@/components/diff/image-diff';

import { commands } from './ipc';

/** Give a merge request's pictures to the before and after view. */
export function mergeRequestImageLoader(
  instanceId: number,
  projectId: number,
  baseSha: string,
  headSha: string
): ImageLoader {
  return (file, side) =>
    side === 'old'
      ? commands.getMergeRequestImage(instanceId, projectId, baseSha, file.prevName ?? file.name)
      : commands.getMergeRequestImage(instanceId, projectId, headSha, file.name);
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
