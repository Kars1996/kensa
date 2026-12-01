import type { FileDiffMetadata } from '@pierre/diffs';
import { FaDownload } from 'react-icons/fa';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';

import { COPY } from '@/constants';

import { sidesOf, type MediaSource } from './media';
import { useMediaDownload } from './media-download';

const copy = COPY.media;

const BUTTON =
  'grid size-7 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-white/8 hover:text-foreground disabled:opacity-40 data-popup-open:bg-white/8 data-popup-open:text-foreground';

/**
 * A button in the file header that saves the file as it is, for a picture, a video or any binary.
 * A changed file asks which side. A new or removed file has one side and saves at once.
 */
export function FileDownload({ file, media }: { file: FileDiffMetadata; media: MediaSource }) {
  const { download, busy } = useMediaDownload(media, file);
  const sides = sidesOf(file);
  if (sides.length === 1) {
    const side = sides[0] ?? 'new';
    return (
      <button
        type='button'
        disabled={busy}
        aria-label={copy.download}
        data-tip={`${copy.download} ${media.revision(side)}`}
        onClick={() => void download(side)}
        className={BUTTON}
      >
        <FaDownload size={11} />
      </button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={copy.download} disabled={busy} className={BUTTON}>
        <FaDownload size={11} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuItem onClick={() => void download('new')}>
          {copy.downloadAfter}
          <span className='ml-3 font-mono text-[11px] text-foreground-subtle'>
            {media.revision('new')}
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void download('old')}>
          {copy.downloadBefore}
          <span className='ml-3 font-mono text-[11px] text-foreground-subtle'>
            {media.revision('old')}
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
