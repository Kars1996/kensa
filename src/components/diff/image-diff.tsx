import { useEffect, useRef, useState } from 'react';

import type { FileDiffMetadata } from '@pierre/diffs';

import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

export type ImageLoader = (file: FileDiffMetadata, side: 'old' | 'new') => Promise<string | null>;

const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif|ico|bmp)$/i;

/** `true` for a file name that is a picture the viewer can draw. */
export const isImagePath = (path: string) => IMAGE.test(path);

type Mode = 'swipe' | 'side' | 'fade';
const copy = COPY.imageDiff;

// A checkerboard under the picture, so transparent parts are visible.
const CHECKER =
  'bg-[length:16px_16px] bg-[position:0_0,8px_8px] bg-[image:conic-gradient(#8883_25%,transparent_0_50%,#8883_0_75%,transparent_0)]';

function Picture({
  src,
  label,
  onSize,
  className
}: {
  src: string;
  label: string;
  onSize?: (size: { width: number; height: number }) => void;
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

/** The picture before and after. A slider reveals one over the other, or they sit side by side. */
export function ImageDiff({ file, load }: { file: FileDiffMetadata; load: ImageLoader }) {
  const added = file.type === 'new';
  const removed = file.type === 'deleted';
  const [before, setBefore] = useState<string | null | undefined>(added ? null : undefined);
  const [after, setAfter] = useState<string | null | undefined>(removed ? null : undefined);
  const [mode, setMode] = useState<Mode>('swipe');
  const [split, setSplit] = useState(50);
  const [fade, setFade] = useState(50);
  const [sizes, setSizes] = useState<{
    before?: { width: number; height: number };
    after?: { width: number; height: number };
  }>({});
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    if (!added) void load(file, 'old').then((url) => current && setBefore(url));
    if (!removed) void load(file, 'new').then((url) => current && setAfter(url));
    return () => {
      current = false;
    };
  }, [file, load, added, removed]);

  if (before === undefined || after === undefined) {
    return <p className='px-4 py-8 text-center text-xs text-foreground-subtle'>{copy.loading}</p>;
  }
  if (!before && !after) {
    return (
      <p className='px-4 py-8 text-center text-xs text-foreground-subtle'>{copy.unavailable}</p>
    );
  }

  const both = Boolean(before && after);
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
  const dimensions = (size?: { width: number; height: number }) =>
    size ? `${size.width} × ${size.height}` : '';

  return (
    <div className='flex flex-col gap-3 bg-inset p-4'>
      {both && (
        <div className='flex items-center gap-2'>
          <div className='inline-flex gap-0.5 rounded-[9px] bg-well p-[3px] ring-1 ring-white/7'>
            {(['swipe', 'side', 'fade'] as const).map((value) => (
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
          <span className='flex-1' />
          <span className='font-mono text-[11px] text-foreground-subtle'>
            {dimensions(sizes.before)}
            {sizes.before && sizes.after && ' → '}
            {dimensions(sizes.after)}
          </span>
        </div>
      )}

      {(!both || mode === 'side') && (
        <div className={cn('grid gap-4', both ? 'grid-cols-2' : 'grid-cols-1')}>
          {before && (
            <figure className='flex flex-col gap-1.5'>
              <figcaption className='text-xs text-negative'>{copy.before}</figcaption>
              <div
                className={cn(
                  'grid place-items-center overflow-hidden rounded-lg ring-1 ring-white/8',
                  CHECKER
                )}
              >
                <Picture
                  src={before}
                  label={copy.before}
                  onSize={(size) => setSizes((s) => ({ ...s, before: size }))}
                />
              </div>
            </figure>
          )}
          {after && (
            <figure className='flex flex-col gap-1.5'>
              <figcaption className='text-xs text-positive'>{copy.after}</figcaption>
              <div
                className={cn(
                  'grid place-items-center overflow-hidden rounded-lg ring-1 ring-white/8',
                  CHECKER
                )}
              >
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

      {both && mode === 'swipe' && before && after && (
        <div className='flex flex-col gap-1.5'>
          <div className='flex justify-between text-xs'>
            <span className='text-negative'>{copy.before}</span>
            <span className='text-positive'>{copy.after}</span>
          </div>
          <div
            ref={stage}
            className={cn(
              'relative mx-auto w-fit max-w-full overflow-hidden rounded-lg ring-1 ring-white/8',
              CHECKER
            )}
          >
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

      {both && mode === 'fade' && before && after && (
        <div className='flex flex-col gap-2'>
          <div
            className={cn(
              'relative mx-auto w-fit max-w-full overflow-hidden rounded-lg ring-1 ring-white/8',
              CHECKER
            )}
          >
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
  );
}
