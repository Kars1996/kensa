import { useCallback, useEffect, useRef, useState } from 'react';

import {
  FaCompress,
  FaDownload,
  FaExpand,
  FaPause,
  FaPlay,
  FaRegQuestionCircle,
  FaVolumeMute,
  FaVolumeUp
} from 'react-icons/fa';

import { MediaHelp } from '@/components/diff/media-help';
import { useMediaKeys } from '@/hooks/use-media-keys';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
// A frame step moves this far. The page cannot read the real frame rate.
const FRAME = 1 / 30;

function clock(seconds: number) {
  if (!Number.isFinite(seconds)) return '0:00';
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

function IconButton({
  label,
  onClick,
  children
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type='button'
      aria-label={label}
      data-tip={label}
      onClick={onClick}
      className='grid size-8 place-items-center rounded-md text-white/85 transition-colors hover:bg-white/15 hover:text-white'
    >
      {children}
    </button>
  );
}

type Props = {
  src: string;
  title?: string;
  className?: string;
  /** Adds a download button and the `D` key. */
  onDownload?: () => void;
};

/**
 * A video player in the app's own look. Click to play and drag the bar to seek. The keys work
 * while the pointer is over the player or it has focus, and press `?` to list them: space or K,
 * the arrows for seconds and volume, J and L, M, F, `,` and `.` for frames, 0 to 9, `<` and `>`
 * for speed, Home and End.
 */
export function VideoPlayer({ src, title, className, onDownload }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const idle = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [full, setFull] = useState(false);
  const [shown, setShown] = useState(true);
  const [hover, setHover] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  const wake = useCallback(() => {
    setShown(true);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setShown(false), 2500);
  }, []);
  useEffect(() => () => window.clearTimeout(idle.current), []);

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === frame.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggle = () => {
    const element = video.current;
    if (!element) return;
    if (element.paused) void element.play();
    else element.pause();
  };
  const seekTo = (seconds: number) => {
    const element = video.current;
    if (element) element.currentTime = Math.max(0, Math.min(duration, seconds));
  };
  const fraction = (clientX: number) => {
    const rect = bar.current?.getBoundingClientRect();
    if (!rect) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };
  const scrub = (event: React.PointerEvent) => {
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    seekTo(fraction(event.clientX) * duration);
    const move = (moveEvent: PointerEvent) => seekTo(fraction(moveEvent.clientX) * duration);
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
  };
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void frame.current?.requestFullscreen();
  };
  const applySpeed = (next: number) => {
    setSpeed(next);
    if (video.current) video.current.playbackRate = next;
  };
  // Wraps round after the fastest, for the button.
  const nextSpeed = () => applySpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1);
  const stepSpeed = (by: number) => {
    const at = SPEEDS.indexOf(speed);
    const next = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, at + by))] ?? 1;
    applySpeed(next);
    return `${next}×`;
  };

  // A word on the picture for a key that has no control of its own, such as the volume step.
  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef(0);
  const say = (text: string) => {
    setNote(text);
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(null), 900);
  };
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);
  const [help, setHelp] = useState(false);

  /** Runs the key if the player has it. Gives `true` when it did. */
  const onKey = (event: KeyboardEvent) => {
    const element = video.current;
    if (!element) return false;
    const key = event.key;
    const now = element.currentTime;
    const jump = (seconds: number) => {
      seekTo(now + seconds);
      say(`${seconds > 0 ? '+' : '−'}${Math.abs(seconds)} s`);
    };
    const volume = (by: number) => {
      element.muted = false;
      element.volume = Math.max(0, Math.min(1, Math.round((element.volume + by) * 100) / 100));
      say(`${Math.round(element.volume * 100)}%`);
    };
    if (help && key === 'Escape') setHelp(false);
    else if (key === ' ' || key === 'k' || key === 'K') toggle();
    else if (key === 'ArrowLeft') jump(event.shiftKey ? -10 : -5);
    else if (key === 'ArrowRight') jump(event.shiftKey ? 10 : 5);
    else if (key === 'j' || key === 'J') jump(-10);
    else if (key === 'l' || key === 'L') jump(10);
    else if (key === 'ArrowUp') volume(0.1);
    else if (key === 'ArrowDown') volume(-0.1);
    else if (key === 'm' || key === 'M') element.muted = !element.muted;
    else if (key === 'f' || key === 'F') toggleFull();
    else if ((key === ',' || key === '.') && element.paused) {
      seekTo(now + (key === '.' ? FRAME : -FRAME));
      say(key === '.' ? '+1 frame' : '−1 frame');
    } else if (/^[0-9]$/.test(key) && duration > 0) {
      seekTo((Number(key) / 10) * duration);
      say(`${Number(key) * 10}%`);
    } else if (key === '<') say(stepSpeed(-1));
    else if (key === '>') say(stepSpeed(1));
    else if (key === 'Home') seekTo(0);
    else if (key === 'End') seekTo(duration);
    else if (key === '?') setHelp((value) => !value);
    else if ((key === 'd' || key === 'D') && onDownload) onDownload();
    else return false;
    wake();
    return true;
  };
  const { props: keyProps } = useMediaKeys(onKey);

  if (failed) {
    return (
      <span className='my-2 inline-block rounded-md bg-secondary px-2 py-1 text-xs text-foreground-subtle'>
        {title || 'Video unavailable'}
      </span>
    );
  }

  const played = duration > 0 ? time / duration : 0;
  return (
    <div
      ref={frame}
      tabIndex={0}
      {...keyProps}
      onPointerMove={wake}
      onPointerLeave={() => {
        keyProps.onPointerLeave();
        if (playing) setShown(false);
      }}
      className={cn(
        'group/video relative my-2 inline-block max-w-full overflow-hidden rounded-xl bg-black outline-none ring-1 ring-white/10 focus-visible:ring-2 focus-visible:ring-ring/60',
        full && 'flex h-full w-full items-center justify-center rounded-none',
        !shown && playing && 'cursor-none',
        className
      )}
    >
      <video
        ref={video}
        src={src}
        preload='metadata'
        playsInline
        onClick={toggle}
        onDoubleClick={toggleFull}
        onPlay={() => {
          setPlaying(true);
          wake();
        }}
        onPause={() => {
          setPlaying(false);
          setShown(true);
        }}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onProgress={(event) => {
          const element = event.currentTarget;
          if (element.buffered.length > 0) {
            setBuffered(element.buffered.end(element.buffered.length - 1));
          }
        }}
        onVolumeChange={(event) => {
          setVolume(event.currentTarget.volume);
          setMuted(event.currentTarget.muted);
        }}
        onError={() => setFailed(true)}
        className={cn('block max-h-[520px] max-w-full', full && 'max-h-full')}
      />
      {note && (
        <span className='pointer-events-none absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-md bg-black/70 px-2.5 py-1 font-mono text-xs text-white'>
          {note}
        </span>
      )}
      {help && <MediaHelp rows={COPY.media.keys.video} onClose={() => setHelp(false)} />}
      {!playing && (
        <button
          type='button'
          aria-label='Play'
          onClick={toggle}
          className='absolute inset-0 grid place-items-center'
        >
          <span className='grid size-14 place-items-center rounded-full bg-black/60 text-white ring-1 ring-white/25 transition-transform duration-200 group-hover/video:scale-105'>
            <FaPlay size={18} className='translate-x-px' />
          </span>
        </button>
      )}
      <div
        className={cn(
          'absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-gradient-to-t from-black/80 to-transparent px-3 pt-8 pb-2 transition-opacity duration-200',
          shown || !playing ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
      >
        <div
          ref={bar}
          role='slider'
          aria-label='Seek'
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          onPointerDown={scrub}
          onPointerMove={(event) => setHover(fraction(event.clientX))}
          onPointerLeave={() => setHover(null)}
          className='group/bar relative flex h-4 cursor-pointer items-center'
        >
          <div className='relative h-1 w-full overflow-hidden rounded-full bg-white/20 transition-[height] group-hover/bar:h-1.5'>
            <div
              className='absolute inset-y-0 left-0 bg-white/30'
              style={{ width: `${duration > 0 ? (buffered / duration) * 100 : 0}%` }}
            />
            <div
              className='absolute inset-y-0 left-0 rounded-full'
              style={{ width: `${played * 100}%`, background: 'var(--gradient-brand)' }}
            />
          </div>
          <span
            className='absolute size-3 -translate-x-1/2 rounded-full bg-white opacity-0 shadow transition-opacity group-hover/bar:opacity-100'
            style={{ left: `${played * 100}%` }}
          />
          {hover !== null && (
            <span
              className='pointer-events-none absolute -top-5 -translate-x-1/2 rounded bg-black/80 px-1.5 py-px font-mono text-[11px] text-white'
              style={{ left: `${hover * 100}%` }}
            >
              {clock(hover * duration)}
            </span>
          )}
        </div>
        <div className='flex items-center gap-0.5'>
          <IconButton label={playing ? 'Pause' : 'Play'} onClick={toggle}>
            {playing ? <FaPause size={12} /> : <FaPlay size={12} />}
          </IconButton>
          <div className='group/volume flex items-center'>
            <IconButton
              label={muted ? 'Unmute' : 'Mute'}
              onClick={() => {
                if (video.current) video.current.muted = !video.current.muted;
              }}
            >
              {muted || volume === 0 ? <FaVolumeMute size={13} /> : <FaVolumeUp size={13} />}
            </IconButton>
            <input
              type='range'
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label='Volume'
              onChange={(event) => {
                const element = video.current;
                if (!element) return;
                element.muted = false;
                element.volume = Number(event.target.value);
              }}
              className='h-1 w-0 cursor-pointer accent-white opacity-0 transition-[width,opacity] duration-200 group-hover/volume:w-16 group-hover/volume:opacity-100'
            />
          </div>
          <span className='ml-1 font-mono text-[11.5px] text-white/80 tabular-nums'>
            {clock(time)} / {clock(duration)}
          </span>
          <span className='flex-1' />
          <button
            type='button'
            aria-label='Playback speed'
            data-tip='Playback speed'
            onClick={nextSpeed}
            className='h-8 min-w-9 rounded-md px-2 font-mono text-[12px] text-white/85 transition-colors hover:bg-white/15 hover:text-white'
          >
            {speed}×
          </button>
          {onDownload && (
            <IconButton label={COPY.media.download} onClick={onDownload}>
              <FaDownload size={12} />
            </IconButton>
          )}
          <IconButton label={COPY.imageDiff.help} onClick={() => setHelp((value) => !value)}>
            <FaRegQuestionCircle size={13} />
          </IconButton>
          {document.pictureInPictureEnabled && (
            <IconButton
              label='Picture in picture'
              onClick={() => {
                if (document.pictureInPictureElement) void document.exitPictureInPicture();
                else void video.current?.requestPictureInPicture();
              }}
            >
              <svg width='14' height='14' viewBox='0 0 16 16' fill='none' stroke='currentColor'>
                <rect x='1.5' y='3' width='13' height='10' rx='1.5' strokeWidth='1.3' />
                <rect
                  x='8'
                  y='7.5'
                  width='5'
                  height='3.5'
                  rx='.8'
                  fill='currentColor'
                  stroke='none'
                />
              </svg>
            </IconButton>
          )}
          <IconButton label={full ? 'Exit full screen' : 'Full screen'} onClick={toggleFull}>
            {full ? <FaCompress size={12} /> : <FaExpand size={12} />}
          </IconButton>
        </div>
      </div>
    </div>
  );
}
