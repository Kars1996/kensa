import { useEffect, useState } from 'react';

import type { FileDiffMetadata } from '@pierre/diffs';
import { FaDownload } from 'react-icons/fa';

import { VideoPlayer } from '@/components/global/video-player';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { sidesOf, type MediaSide, type MediaSource } from './media';
import { useMediaDownload } from './media-download';

const copy = COPY.imageDiff;

function Side({
  side,
  url,
  media,
  file,
  both
}: {
  side: MediaSide;
  url: string | null;
  media: MediaSource;
  file: FileDiffMetadata;
  both: boolean;
}) {
  const { download, busy } = useMediaDownload(media, file);
  const before = side === 'old';
  return (
    <figure className='flex min-w-0 flex-col gap-1.5'>
      <figcaption className='flex items-center gap-2 text-xs'>
        <span className={before ? 'text-negative' : 'text-positive'}>
          {before ? copy.before : copy.after}
          <span className='font-mono text-foreground-subtle'> {media.revision(side)}</span>
        </span>
        <span className='flex-1' />
        <button
          type='button'
          disabled={busy}
          onClick={() => void download(side)}
          className='inline-flex h-6 items-center gap-1.5 rounded-md px-2 font-medium text-foreground-muted transition-colors hover:bg-white/8 hover:text-foreground disabled:opacity-40'
        >
          <FaDownload size={10} />
          {both
            ? before
              ? COPY.media.downloadBefore
              : COPY.media.downloadAfter
            : COPY.media.download}
        </button>
      </figcaption>
      {url ? (
        <VideoPlayer
          src={url}
          title={file.name}
          className='my-0 flex w-full items-center justify-center'
          onDownload={() => void download(side)}
        />
      ) : (
        <p className='rounded-lg bg-well px-4 py-8 text-center text-xs text-foreground-subtle ring-1 ring-white/7'>
          {COPY.media.tooBig}
        </p>
      )}
    </figure>
  );
}

/**
 * The video before and after, each in its own player with the keys of the player: space, the
 * arrows, `?` for the list. A file too large to preview still has its download button.
 */
export function VideoDiff({ file, media }: { file: FileDiffMetadata; media: MediaSource }) {
  const sides = sidesOf(file);
  const [urls, setUrls] = useState<Partial<Record<MediaSide, string | null>>>({});
  const { load } = media;
  useEffect(() => {
    let current = true;
    for (const side of sides) {
      void load(file, side).then(
        (url) => current && setUrls((known) => ({ ...known, [side]: url }))
      );
    }
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, load]);

  if (sides.some((side) => urls[side] === undefined)) {
    return <p className='px-4 py-8 text-center text-xs text-foreground-subtle'>{copy.loading}</p>;
  }
  const both = sides.length > 1;
  return (
    <div className={cn('grid gap-4 bg-inset p-4', both ? 'grid-cols-2' : 'grid-cols-1')}>
      {sides.map((side) => (
        <Side
          key={side}
          side={side}
          url={urls[side] ?? null}
          media={media}
          file={file}
          both={both}
        />
      ))}
    </div>
  );
}
