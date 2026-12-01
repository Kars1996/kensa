import { useEffect, useRef, useState } from 'react';

import type { FileDiffMetadata } from '@pierre/diffs';
import { FaDownload, FaMinus, FaPlus, FaRegQuestionCircle } from 'react-icons/fa';

import { useMediaKeys } from '@/hooks/use-media-keys';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { sidesOf, type MediaSide, type MediaSource } from './media';
import { useMediaDownload } from './media-download';
import { MediaHelp } from './media-help';

const MODES = ['swipe', 'side', 'fade', 'before', 'after'] as const;
type Mode = (typeof MODES)[number];
const copy = COPY.imageDiff;

const ZOOM_STEP = 1.25;
const ZOOM_MAX = 8;
// How far an arrow key moves the picture when it is zoomed.
const PAN_STEP = 56;

// A checkerboard under the picture, so transparent parts are visible.
const CHECKER =
  'bg-[length:16px_16px] bg-[position:0_0,8px_8px] bg-[image:conic-gradient(#8883_25%,transparent_0_50%,#8883_0_75%,transparent_0)]';

type Size = { width: number; height: number };

function Picture({
  src,
  label,
  onSize,
  className
}: {
  src: string;
  label: string;
  onSize?: (size: Size) => void;
  className?: string;
}) {
  return (
    <img
      src={src}
      alt={label}
      draggable={false}
      onLoad={(event) =>
        onSize?.({
          width: event.currentTarget.naturalWidth,
          height: event.currentTarget.naturalHeight
        })
      }
      className={cn('block max-h-[460px] max-w-full select-none', className)}
    />
  );
}

const TOOL =
  'inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-foreground-muted transition-colors hover:bg-white/8 hover:text-foreground disabled:pointer-events-none disabled:opacity-40';

/**
 * The picture before and after. A slider reveals one over the other, or they sit side by side,
 * fade into each other, or show alone. Zoom with `+` and `−`, move with the arrows, change mode
 * with `[` and `]`, save with the buttons, and press `?` for every key. Keys work while the pointer
 * is over the viewer or it has focus.
 */
export function ImageDiff({ file, media }: { file: FileDiffMetadata; media: MediaSource }) {
  const sides = sidesOf(file);
  const added = !sides.includes('old');
  const removed = !sides.includes('new');
  const [before, setBefore] = useState<string | null | undefined>(added ? null : undefined);
  const [after, setAfter] = useState<string | null | undefined>(removed ? null : undefined);
  const [mode, setMode] = useState<Mode>('swipe');
  const [split, setSplit] = useState(50);
  const [fade, setFade] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [help, setHelp] = useState(false);
  const [sizes, setSizes] = useState<{ before?: Size; after?: Size }>({});
  const stage = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const { download, busy } = useMediaDownload(media, file);

  const { load } = media;
  useEffect(() => {
    let current = true;
    if (!added) void load(file, 'old').then((url) => current && setBefore(url));
    if (!removed) void load(file, 'new').then((url) => current && setAfter(url));
    return () => {
      current = false;
    };
  }, [file, load, added, removed]);

  const both = Boolean(before && after);
  const moveMode = (by: number) =>
    setMode((value) => MODES[(MODES.indexOf(value) + by + MODES.length) % MODES.length] ?? 'swipe');
  const zoomTo = (next: number) => {
    const clamped = Math.max(1, Math.min(ZOOM_MAX, Math.round(next * 100) / 100));
    setZoom(clamped);
    if (clamped === 1) viewport.current?.scrollTo({ left: 0, top: 0 });
  };

  const onKey = (event: KeyboardEvent) => {
    const key = event.key;
    const onSlider =
      event.target instanceof HTMLElement && event.target.getAttribute('role') === 'slider';
    if (help && key === 'Escape') setHelp(false);
    else if (key === '?') setHelp((value) => !value);
    else if (key === '+' || key === '=') zoomTo(zoom * ZOOM_STEP);
    else if (key === '-' || key === '_') zoomTo(zoom / ZOOM_STEP);
    else if (key === '0') zoomTo(1);
    else if (key === ']' && both) moveMode(1);
    else if (key === '[' && both) moveMode(-1);
    else if (zoom > 1 && key.startsWith('Arrow') && !onSlider) {
      const x = key === 'ArrowLeft' ? -PAN_STEP : key === 'ArrowRight' ? PAN_STEP : 0;
      const y = key === 'ArrowUp' ? -PAN_STEP : key === 'ArrowDown' ? PAN_STEP : 0;
      viewport.current?.scrollBy({ left: x, top: y });
    } else if (both && !onSlider && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      moveMode(key === 'ArrowRight' ? 1 : -1);
    } else if (key === 'd' || key === 'D') {
      const side: MediaSide = event.shiftKey && before ? 'old' : after ? 'new' : 'old';
      void download(side);
    } else return false;
    return true;
  };
  const { props: keyProps } = useMediaKeys(onKey);

  if (before === undefined || after === undefined) {
    return <p className='px-4 py-8 text-center text-xs text-foreground-subtle'>{copy.loading}</p>;
  }

  const drag = (event: React.PointerEvent) => {
    const element = stage.current;
    if (!element) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const move = (clientX: number) => {
      const rect = element.getBoundingClientRect();
      setSplit(Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)));
    };
    move(event.clientX);
    const onMove = (moveEvent: PointerEvent) => move(moveEvent.clientX);
    const onUp = () => {
      event.currentTarget.removeEventListener('pointermove', onMove as EventListener);
      event.currentTarget.removeEventListener('pointerup', onUp);
    };
    event.currentTarget.addEventListener('pointermove', onMove as EventListener);
    event.currentTarget.addEventListener('pointerup', onUp);
  };
  const dimensions = (size?: Size) => (size ? `${size.width} × ${size.height}` : '');
  const revision = (side: MediaSide) => media.revision(side);
  const caption = (side: MediaSide) => (
    <span className='font-mono text-foreground-subtle'> {revision(side)}</span>
  );
  const frame = cn('overflow-hidden rounded-lg ring-1 ring-white/8', CHECKER);
  const show = !both ? (before ? 'before' : 'after') : mode;
  const hasPicture = Boolean(before || after);

  return (
    <div
      tabIndex={0}
      {...keyProps}
      className='relative flex flex-col gap-3 bg-inset p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset'
    >
      <div className='flex flex-wrap items-center gap-2'>
        {both && (
          <div className='inline-flex gap-0.5 rounded-[9px] bg-well p-[3px] ring-1 ring-white/7'>
            {MODES.map((value) => (
              <button
                key={value}
                type='button'
                onClick={() => setMode(value)}
                className={cn(
                  'h-6 rounded-md px-2.5 text-xs font-medium text-foreground-muted transition-colors hover:text-foreground',
                  mode === value && 'bg-secondary text-foreground'
                )}
              >
                {copy.modes[value]}
              </button>
            ))}
          </div>
        )}
        {hasPicture && (
          <div className='inline-flex items-center gap-0.5'>
            <button
              type='button'
              data-tip={copy.zoomOut}
              data-tip-keys='−'
              aria-label={copy.zoomOut}
              disabled={zoom <= 1}
              onClick={() => zoomTo(zoom / ZOOM_STEP)}
              className={cn(TOOL, 'px-1.5')}
            >
              <FaMinus size={9} />
            </button>
            <button
              type='button'
              data-tip={copy.zoomReset}
              data-tip-keys='0'
              onClick={() => zoomTo(1)}
              className={cn(TOOL, 'min-w-11 justify-center font-mono tabular-nums')}
            >
              {copy.zoomLevel(Math.round(zoom * 100))}
            </button>
            <button
              type='button'
              data-tip={copy.zoomIn}
              data-tip-keys='+'
              aria-label={copy.zoomIn}
              disabled={zoom >= ZOOM_MAX}
              onClick={() => zoomTo(zoom * ZOOM_STEP)}
              className={cn(TOOL, 'px-1.5')}
            >
              <FaPlus size={9} />
            </button>
          </div>
        )}
        <span className='flex-1' />
        {both && (
          <span className='font-mono text-[11px] text-foreground-subtle'>
            {dimensions(sizes.before)}
            {sizes.before && sizes.after && ' → '}
            {dimensions(sizes.after)}
          </span>
        )}
        {sides.map((side) => (
          <button
            key={side}
            type='button'
            disabled={busy}
            onClick={() => void download(side)}
            className={TOOL}
          >
            <FaDownload size={10} />
            {sides.length > 1
              ? side === 'old'
                ? COPY.media.downloadBefore
                : COPY.media.downloadAfter
              : COPY.media.download}
          </button>
        ))}
        <button
          type='button'
          data-tip={copy.help}
          data-tip-keys='?'
          aria-label={copy.help}
          onClick={() => setHelp((value) => !value)}
          className={cn(TOOL, 'px-1.5')}
        >
          <FaRegQuestionCircle size={12} />
        </button>
      </div>

      {!hasPicture && (
        <p className='px-4 py-6 text-center text-xs text-foreground-subtle'>{copy.unavailable}</p>
      )}

      {hasPicture && (
        <div
          ref={viewport}
          className={cn(
            'rounded-lg',
            zoom > 1 ? 'max-h-[600px] overflow-auto' : 'overflow-visible'
          )}
        >
          {/* CSS zoom scales the layout, so the scroll area grows with the picture. */}
          <div style={{ zoom }} className='min-w-0'>
            {(show === 'side' || show === 'before' || show === 'after') && (
              <div
                className={cn(
                  'grid gap-4',
                  show === 'side' ? 'grid-cols-2' : 'grid-cols-1 justify-items-center'
                )}
              >
                {before && (show === 'side' || show === 'before') && (
                  <figure className='flex flex-col gap-1.5'>
                    <figcaption className='text-xs text-negative'>
                      {copy.before}
                      {caption('old')}
                    </figcaption>
                    <div className={cn('grid place-items-center', frame)}>
                      <Picture
                        src={before}
                        label={copy.before}
                        onSize={(size) => setSizes((s) => ({ ...s, before: size }))}
                      />
                    </div>
                  </figure>
                )}
                {after && (show === 'side' || show === 'after') && (
                  <figure className='flex flex-col gap-1.5'>
                    <figcaption className='text-xs text-positive'>
                      {copy.after}
                      {caption('new')}
                    </figcaption>
                    <div className={cn('grid place-items-center', frame)}>
                      <Picture
                        src={after}
                        label={copy.after}
                        onSize={(size) => setSizes((s) => ({ ...s, after: size }))}
                      />
                    </div>
                  </figure>
                )}
              </div>
            )}

            {show === 'swipe' && before && after && (
              <div className='flex flex-col gap-1.5'>
                <div className='flex justify-between text-xs'>
                  <span className='text-negative'>{copy.before}</span>
                  <span className='text-positive'>{copy.after}</span>
                </div>
                <div ref={stage} className={cn('relative mx-auto w-fit max-w-full', frame)}>
                  <Picture
                    src={before}
                    label={copy.before}
                    onSize={(size) => setSizes((s) => ({ ...s, before: size }))}
                  />
                  <div className='absolute inset-0' style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
                    <Picture
                      src={after}
                      label={copy.after}
                      onSize={(size) => setSizes((s) => ({ ...s, after: size }))}
                      className='size-full max-h-none object-fill'
                    />
                  </div>
                  <div
                    role='slider'
                    aria-label={copy.slider}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(split)}
                    tabIndex={0}
                    onPointerDown={drag}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowLeft') setSplit((value) => Math.max(0, value - 2));
                      if (event.key === 'ArrowRight') setSplit((value) => Math.min(100, value + 2));
                    }}
                    className='absolute inset-y-0 w-6 -translate-x-1/2 cursor-ew-resize outline-none'
                    style={{ left: `${split}%` }}
                  >
                    <span className='absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.35)]' />
                    <span className='absolute top-1/2 left-1/2 grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[10px] text-black shadow-md'>
                      ⇆
                    </span>
                  </div>
                </div>
              </div>
            )}

            {show === 'fade' && before && after && (
              <div className='flex flex-col gap-2'>
                <div className={cn('relative mx-auto w-fit max-w-full', frame)}>
                  <Picture
                    src={before}
                    label={copy.before}
                    onSize={(size) => setSizes((s) => ({ ...s, before: size }))}
                  />
                  <div className='absolute inset-0' style={{ opacity: fade / 100 }}>
                    <Picture
                      src={after}
                      label={copy.after}
                      onSize={(size) => setSizes((s) => ({ ...s, after: size }))}
                      className='size-full max-h-none object-fill'
                    />
                  </div>
                </div>
                <input
                  type='range'
                  min={0}
                  max={100}
                  value={fade}
                  aria-label={copy.fade}
                  onChange={(event) => setFade(Number(event.target.value))}
                  className='mx-auto w-64 accent-white'
                />
              </div>
            )}
          </div>
        </div>
      )}
      {help && <MediaHelp rows={COPY.media.keys.image} onClose={() => setHelp(false)} />}
    </div>
  );
}
