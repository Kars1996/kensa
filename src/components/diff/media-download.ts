import { useCallback, useState } from 'react';

import type { FileDiffMetadata } from '@pierre/diffs';
import { save } from '@tauri-apps/plugin-dialog';
import { revealItemInDir } from '@tauri-apps/plugin-opener';

import { toast } from '@/components/global/toaster';
import { formatBytes } from '@/lib/format';
import { describeError } from '@/lib/ipc';
import { fileNameOf } from '@/lib/paths';

import { COPY } from '@/constants';

import { mediaFileName, type MediaSide, type MediaSource } from './media';

const copy = COPY.media;

/**
 * Save one side of a file to a place the user picks. The core copies the bytes from the host or
 * the repo to the file, so a large video never passes through the page. A toast says where it
 * went and offers to show it in the folder.
 */
export function useMediaDownload(media: MediaSource | undefined, file: FileDiffMetadata) {
  const [busy, setBusy] = useState(false);
  const download = useCallback(
    async (side: MediaSide) => {
      if (!media || busy) return;
      const path = side === 'old' ? (file.prevName ?? file.name) : file.name;
      const name = mediaFileName(path, side, media.revision(side));
      try {
        const dest = await save({ defaultPath: name });
        if (!dest) return;
        setBusy(true);
        const bytes = await media.save(file, side, dest);
        toast(copy.saved(fileNameOf(dest, name), formatBytes(bytes)), {
          action: { label: copy.showInFolder, run: () => void revealItemInDir(dest) }
        });
      } catch (error) {
        toast(`${copy.saveFailed} ${describeError(error)}`, { tone: 'error' });
      } finally {
        setBusy(false);
      }
    },
    [media, file, busy]
  );
  return { download, busy };
}
