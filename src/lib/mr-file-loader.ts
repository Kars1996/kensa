import type { FileDiffContentsLoader } from '@pierre/diffs';

import { commands } from './ipc';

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
