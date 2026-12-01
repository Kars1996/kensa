// No runtime imports, so a Node script can test the name rules.
import type { FileDiffMetadata } from '@pierre/diffs';

export type MediaSide = 'old' | 'new';

/** Where the pictures, videos and files of a diff come from, and how they are saved. */
export type MediaSource = {
  /** One side as a data URL, or `null` when it is not there or is too large to preview. */
  load: (file: FileDiffMetadata, side: MediaSide) => Promise<string | null>;
  /** Write one side to a path the user chose. Gives the size in bytes. */
  save: (file: FileDiffMetadata, side: MediaSide, dest: string) => Promise<number>;
  /** A short name for the commit of one side, such as `a1b2c3d`. It goes into the file name. */
  revision: (side: MediaSide) => string;
};

const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif|ico|bmp)$/i;
const VIDEO = /\.(mp4|m4v|webm|mov|ogv)$/i;
const BINARY =
  /\.(pdf|zip|gz|tgz|tar|7z|rar|woff2?|ttf|otf|eot|mp3|wav|ogg|flac|m4a|aac|exe|dll|so|dylib|bin|jar|wasm|psd|sketch|fig|ai|xcf|doc|docx|xls|xlsx|ppt|pptx|sqlite|db)$/i;

/** `true` for a file name that is a picture the viewer can draw. */
export const isImagePath = (path: string) => IMAGE.test(path);

/** `true` for a file name that is a video the viewer can play. */
export const isVideoPath = (path: string) => VIDEO.test(path);

/**
 * `true` when a file can be saved as it is: a picture, a video, a known binary type, or any file
 * the patch only calls binary (a change with no hunks that did not move).
 */
export function isDownloadable(file: Pick<FileDiffMetadata, 'name' | 'hunks' | 'prevName'>) {
  return (
    isImagePath(file.name) ||
    isVideoPath(file.name) ||
    BINARY.test(file.name) ||
    (file.hunks.length === 0 && !file.prevName)
  );
}

/** The side that has the file: both for a changed file, one for a new or a removed file. */
export function sidesOf(file: Pick<FileDiffMetadata, 'type'>): MediaSide[] {
  if (file.type === 'new') return ['new'];
  if (file.type === 'deleted') return ['old'];
  return ['old', 'new'];
}

/**
 * The name a saved file gets: the old name with the side and the short commit before the
 * extension, such as `logo.after-a1b2c3d.png`. A side with no commit keeps the side only.
 */
export function mediaFileName(path: string, side: MediaSide, revision: string) {
  const name = path.split('/').pop() || 'file';
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : '';
  const tag = `${side === 'old' ? 'before' : 'after'}${revision ? `-${revision}` : ''}`;
  return `${stem}.${tag}${extension}`;
}
