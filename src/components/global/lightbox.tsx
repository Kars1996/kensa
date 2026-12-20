import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { save } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import { AnimatePresence, motion } from 'motion/react';
import { FaChevronDown, FaChevronUp, FaDownload, FaLink, FaTimes } from 'react-icons/fa';

import { useAsset } from '@/hooks/use-asset';
import { commands, describeError } from '@/lib/ipc';
import { fileNameOf } from '@/lib/paths';
import { instancesQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

export type LightboxImage = {
  /** The address as written in the markdown, after GitLab paths are resolved. */
  resolved: string;
  alt: string;
};

type Session = {
  images: LightboxImage[];
  index: number;
  instanceId: number;
  projectId: number;
  /** Where the small picture was, so the big one can grow out of it. */
  origin?: DOMRect;
};

type LightboxApi = {
  open: (session: Session) => void;
  /** The `resolved` address of the picture on show, so its inline copy can step aside. */
  activeId: string | null;
};

const LightboxContext = createContext<LightboxApi>({ open: () => undefined, activeId: null });

export function useLightbox() {
  return useContext(LightboxContext);
}

const copy = COPY.lightbox;

function fileName(resolved: string) {
  return decodeURIComponent(fileNameOf(resolved.split('?')[0], 'image'));
}

function ToolButton({
  label,
  onClick,
  disabled,
  children
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type='button'
      data-tip={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className='inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-foreground-muted transition-colors hover:bg-white/8 hover:text-foreground disabled:pointer-events-none disabled:opacity-35'
    >
      {children}
    </button>
  );
}

function Viewer({
  session,
  onChange,
  onClose
}: {
  session: Session;
  onChange: (index: number) => void;
  onClose: () => void;
}) {
  const { images, index, instanceId, projectId, origin } = session;
  const image = images[index];
  const { data: instances = [] } = useQuery(instancesQuery);
  const baseUrl = instances.find((instance) => instance.id === instanceId)?.baseUrl ?? '';
  const onHost =
    image.resolved.startsWith('/') || (baseUrl !== '' && image.resolved.startsWith(baseUrl));
  const loaded = useAsset(
    onHost ? instanceId : undefined,
    onHost ? image.resolved : null,
    projectId
  );
  const shown = onHost ? loaded : image.resolved;
  const link = image.resolved.startsWith('/') ? `${baseUrl}${image.resolved}` : image.resolved;
  const [full, setFull] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const step = useCallback(
    (by: number) => {
      const next = index + by;
      if (next >= 0 && next < images.length) onChange(next);
    },
    [index, images.length, onChange]
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') step(-1);
      else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') step(1);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, onClose]);

  const download = async () => {
    if (!onHost) {
      void openUrl(link);
      return;
    }
    try {
      const path = await save({ defaultPath: fileName(image.resolved) });
      if (!path) return;
      await commands.saveAsset(instanceId, projectId, image.resolved, path);
      setNote(copy.saved);
    } catch (error) {
      setNote(describeError(error));
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setNote(copy.copied);
    } catch {
      setNote(copy.copyFailed);
    }
  };

  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(null), 1800);
    return () => window.clearTimeout(timer);
  }, [note]);

  // The picture grows out of where it was on the page.
  const grow = (element: HTMLImageElement) => {
    if (!origin || typeof element.animate !== 'function') return;
    const to = element.getBoundingClientRect();
    if (to.width === 0 || to.height === 0) return;
    element.style.transformOrigin = 'top left';
    element.animate(
      [
        {
          transform: `translate(${origin.left - to.left}px, ${origin.top - to.top}px) scale(${origin.width / to.width}, ${origin.height / to.height})`
        },
        { transform: 'none' }
      ],
      { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  };

  const bar =
    'absolute z-10 flex items-center gap-0.5 rounded-lg bg-black/55 p-1 ring-1 ring-white/10';
  return (
    <motion.div
      className='fixed inset-0 z-[70] bg-[#0A0A09]/92'
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      role='dialog'
      aria-modal
      aria-label={image.alt || copy.title}
    >
      <div className='absolute inset-0 overflow-auto' onClick={onClose}>
        <div className={cn('flex min-h-full p-14', full ? 'w-max min-w-full' : 'min-w-full')}>
          {shown === undefined ? (
            <span className='m-auto h-24 w-40 animate-pulse rounded-lg bg-secondary' />
          ) : shown === null ? (
            <span className='m-auto text-sm text-foreground-subtle'>
              {COPY.editor.imageUnavailable}
            </span>
          ) : (
            <img
              src={shown}
              alt={image.alt}
              onLoad={(event) => grow(event.currentTarget)}
              onClick={(event) => {
                event.stopPropagation();
                setFull((value) => !value);
              }}
              className={cn(
                'm-auto',
                full
                  ? 'max-w-none shrink-0 cursor-zoom-out'
                  : 'max-h-[calc(100vh-7rem)] max-w-[calc(100vw-7rem)] cursor-zoom-in rounded-md object-contain'
              )}
            />
          )}
        </div>
      </div>
      <div className={cn(bar, 'top-3 left-3')}>
        <ToolButton label={copy.close} onClick={onClose}>
          <FaTimes size={11} />
        </ToolButton>
        {images.length > 1 && (
          <span className='px-2 text-xs text-foreground-muted tabular-nums'>
            {index + 1} / {images.length}
          </span>
        )}
      </div>
      <span className='pointer-events-none absolute top-4 left-1/2 max-w-[40%] -translate-x-1/2 truncate text-xs text-foreground-subtle'>
        {note ?? image.alt}
      </span>
      <div className={cn(bar, 'top-3 right-3')}>
        <ToolButton label={full ? copy.fit : copy.full} onClick={() => setFull((value) => !value)}>
          {full ? copy.fit : copy.full}
        </ToolButton>
        <ToolButton label={copy.download} onClick={() => void download()}>
          <FaDownload size={11} />
        </ToolButton>
        <ToolButton label={copy.copyLink} onClick={() => void copyLink()}>
          <FaLink size={11} />
        </ToolButton>
      </div>
      {images.length > 1 && (
        <div className={cn(bar, 'top-1/2 right-3 -translate-y-1/2 flex-col')}>
          <ToolButton label={copy.previous} onClick={() => step(-1)} disabled={index === 0}>
            <FaChevronUp size={11} />
          </ToolButton>
          <ToolButton
            label={copy.next}
            onClick={() => step(1)}
            disabled={index === images.length - 1}
          >
            <FaChevronDown size={11} />
          </ToolButton>
        </div>
      )}
    </motion.div>
  );
}

/** Holds the picture on show and draws its dialog. Any markdown picture can open it. */
export function LightboxProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const open = useCallback((next: Session) => setSession(next), []);
  const close = useCallback(() => setSession(null), []);
  const change = useCallback(
    (index: number) =>
      setSession((current) => (current ? { ...current, index, origin: undefined } : current)),
    []
  );
  const activeId = session ? session.images[session.index].resolved : null;
  const api = useMemo(() => ({ open, activeId }), [open, activeId]);
  return (
    <LightboxContext.Provider value={api}>
      {children}
      <AnimatePresence>
        {session && (
          <Viewer key={`${session.index}`} session={session} onChange={change} onClose={close} />
        )}
      </AnimatePresence>
    </LightboxContext.Provider>
  );
}
