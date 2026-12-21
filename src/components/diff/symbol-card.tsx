import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'motion/react';
import { FaExclamationTriangle } from 'react-icons/fa';

import { Markdown } from '@/components/global/markdown';
import { Skeleton } from '@/components/ui/skeleton';
import type { LspBinding } from '@/hooks/use-lsp';
import type { LspHover, LspLocation, LspSignatureHelp } from '@/lib/bindings.gen';
import { describeError } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';
import { clamp, cn } from '@/lib/utils';

import { LSP_COPY } from '@/constants';

import { CodeBlock } from './code-block';
import { splitPath } from './patch-stats';

const CARD_WIDTH = 440;
/** Below this much room under the name, the card opens above it. */
const ROOM_BELOW = 220;
const MAX_REFERENCES = 12;
const EASE = [0.22, 1, 0.36, 1] as const;

export type SymbolAnchor = { path: string; line: number; character: number; rect: DOMRect };

function renderCode(code: string, language: string) {
  return <CodeBlock code={code} language={language} />;
}

/** Documentation from a server: no host, so links open in the browser and nothing becomes a mention. */
function Docs({ source }: { source: string }) {
  return (
    <Markdown
      source={source}
      instanceId={0}
      projectId={0}
      projectPath=''
      renderCode={renderCode}
      className='text-[13px] leading-5'
    />
  );
}

/** The call around the name, with the parameter at the name marked, as an editor shows it. */
function CallSignature({ help }: { help: LspSignatureHelp }) {
  const [start, end] = help.parameter ?? [0, 0];
  return (
    <div className='mt-3 edge-t pt-2.5'>
      <p className='mb-1.5 eyebrow'>{LSP_COPY.card.inCall}</p>
      <p className='rounded-lg surface-well px-3 py-1.5 font-mono text-[12px] leading-5 break-words whitespace-pre-wrap text-foreground-muted'>
        {help.label.slice(0, start)}
        {end > start && (
          <mark className='rounded-[3px] bg-info/20 px-0.5 text-foreground'>
            {help.label.slice(start, end)}
          </mark>
        )}
        {help.label.slice(Math.max(start, end))}
      </p>
      {help.parameterDocumentation && (
        <div className='mt-2'>
          <Docs source={help.parameterDocumentation} />
        </div>
      )}
    </div>
  );
}

function HoverBody({ hover, help }: { hover: LspHover; help: LspSignatureHelp | null }) {
  // The signature help repeats the hover when the name is the function being called.
  const sameCall = help && hover.signature?.code.trim() === help.label.trim();
  return (
    <>
      {hover.signature && (
        <CodeBlock code={hover.signature.code} language={hover.signature.language} />
      )}
      {hover.documentation && (
        <div className={cn(hover.signature && 'mt-2.5')}>
          <Docs source={hover.documentation} />
        </div>
      )}
      {help && !sameCall && <CallSignature help={help} />}
    </>
  );
}

/** The shape of a signature and two lines of text, while the server thinks. */
function CardSkeleton() {
  return (
    <div aria-busy className='flex flex-col gap-2'>
      <span className='sr-only'>{LSP_COPY.card.loading}</span>
      <Skeleton className='h-8 w-full rounded-lg' />
      <Skeleton className='h-3 w-11/12' />
      <Skeleton className='h-3 w-2/3' />
    </div>
  );
}

function CardError({ error }: { error: unknown }) {
  return (
    <div role='alert' className='flex gap-2.5'>
      <FaExclamationTriangle size={12} className='mt-0.5 shrink-0 text-warning' />
      <div className='min-w-0'>
        <p className='font-medium'>{LSP_COPY.jump.failed}</p>
        <p className='mt-0.5 field-hint break-words'>{describeError(error)}</p>
      </div>
    </div>
  );
}

/** Up and down move between the rows of a list of buttons. */
function moveFocus(event: KeyboardEvent<HTMLUListElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const rows = Array.from(event.currentTarget.querySelectorAll('button'));
  const index = rows.indexOf(document.activeElement as HTMLButtonElement);
  const next = rows[clamp(index + (event.key === 'ArrowDown' ? 1 : -1), 0, rows.length - 1)];
  event.preventDefault();
  next?.focus();
}

function ReferenceList({
  places,
  onOpen
}: {
  places: LspLocation[];
  onOpen: (place: LspLocation) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  // The list opens from a button, so the keyboard follows into it.
  useEffect(() => {
    listRef.current?.querySelector('button')?.focus({ preventScroll: true });
  }, []);
  if (places.length === 0) {
    return <p className='field-hint'>{LSP_COPY.card.noReferences}</p>;
  }
  const hidden = places.length - MAX_REFERENCES;
  return (
    <>
      <p className='mb-1 eyebrow'>{LSP_COPY.card.referencesTitle(places.length)}</p>
      <ul ref={listRef} onKeyDown={moveFocus} className='-mx-1 flex flex-col'>
        {places.slice(0, MAX_REFERENCES).map((place) => {
          const { dir, name } = splitPath(place.relative ?? place.path);
          return (
            <li key={`${place.path}:${place.line}:${place.character}`}>
              <button
                type='button'
                onClick={() => onOpen(place)}
                className='flex w-full flex-col rounded-md px-2 py-1 text-left transition-colors outline-none hover:bg-surface-3 focus-visible:bg-surface-3 focus-visible:ring-1 focus-visible:ring-info/50'
              >
                <span className='flex min-w-0 items-baseline gap-1.5 text-[12px]'>
                  <span className='truncate font-medium'>{name}</span>
                  <span className='font-mono text-[11px] text-foreground-subtle'>
                    {place.line + 1}
                  </span>
                  <span className='truncate text-[11px] text-foreground-subtle'>{dir}</span>
                </span>
                <span className='truncate font-mono text-[12px] text-foreground-muted'>
                  {place.preview}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && <p className='mt-1 px-1 field-hint'>{LSP_COPY.card.more(hidden)}</p>}
    </>
  );
}

type CardProps = {
  anchor: SymbolAnchor;
  lsp: LspBinding;
  onEnter: () => void;
  onLeave: () => void;
  onClose: () => void;
};

/** What a language server knows about one name: its type and docs, with ways to follow it. */
export function SymbolCard({ anchor, lsp, onEnter, onLeave, onClose }: CardProps) {
  const { path, line, character, rect } = anchor;
  const reduce = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const hover = useQuery({
    queryKey: [...queryKeys.lspHover(lsp.repoId, lsp.gitRef, path, line, character)],
    queryFn: () => lsp.hover(path, line, character),
    staleTime: 60_000,
    retry: false
  });
  // Many servers have no signature help, or none here. Either way the card goes on without it.
  const signature = useQuery({
    queryKey: [...queryKeys.lspSignature(lsp.repoId, lsp.gitRef, path, line, character)],
    queryFn: () => lsp.signatureHelp(path, line, character),
    staleTime: 60_000,
    retry: false
  });
  const [listing, setListing] = useState(false);
  const references = useQuery({
    queryKey: [...queryKeys.lspReferences(lsp.repoId, lsp.gitRef, path, line, character)],
    queryFn: () => lsp.references(path, line, character),
    enabled: listing,
    staleTime: 60_000,
    retry: false
  });

  // Nothing to say: no card at all.
  const empty = hover.isSuccess && hover.data === null;
  useEffect(() => {
    if (empty) onClose();
  }, [empty, onClose]);

  // Escape closes it, and so does scrolling the code under it, which would leave it behind.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onScroll = (event: Event) => {
      if (!cardRef.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [onClose]);

  const above = window.innerHeight - (rect.bottom + 8) <= ROOM_BELOW;
  const left = clamp(rect.left, 8, window.innerWidth - CARD_WIDTH - 8);
  const style = above
    ? { bottom: window.innerHeight - rect.top + 8, left, width: CARD_WIDTH }
    : { top: rect.bottom + 8, left, width: CARD_WIDTH };
  const shift = reduce ? 0 : above ? 4 : -4;
  const action =
    'rounded-md px-2 py-1 font-medium text-info transition-colors outline-none hover:bg-surface-3 focus-visible:bg-surface-3 focus-visible:ring-1 focus-visible:ring-info/50';

  return (
    <motion.div
      ref={cardRef}
      role='dialog'
      aria-label={LSP_COPY.card.label}
      style={style}
      initial={{ opacity: 0, y: shift }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: shift }}
      transition={{ duration: reduce ? 0 : 0.14, ease: EASE }}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      className={cn(
        'surface-popup fixed z-50 flex max-h-[min(440px,60vh)] flex-col overflow-hidden rounded-xl text-[13px]',
        above ? 'origin-bottom-left' : 'origin-top-left'
      )}
    >
      <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain p-3'>
        {hover.isPending || signature.isPending ? (
          <CardSkeleton />
        ) : hover.isError ? (
          <CardError error={hover.error} />
        ) : (
          hover.data && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reduce ? 0 : 0.12 }}
            >
              <HoverBody hover={hover.data} help={signature.data ?? null} />
            </motion.div>
          )
        )}
        {listing && (
          <div className='mt-3 edge-t pt-2'>
            {references.isPending ? (
              <div aria-busy className='flex flex-col gap-1.5 pt-1'>
                <span className='sr-only'>{LSP_COPY.card.loading}</span>
                <Skeleton className='h-3 w-1/3' />
                <Skeleton className='h-8 w-full' />
                <Skeleton className='h-8 w-full' />
              </div>
            ) : references.isError ? (
              <CardError error={references.error} />
            ) : (
              <ReferenceList places={references.data} onOpen={lsp.open} />
            )}
          </div>
        )}
      </div>
      {hover.data && (
        <div className='flex shrink-0 items-center gap-1 bg-surface-2 px-1.5 py-1.5 text-xs edge-t'>
          <button
            type='button'
            onClick={() => void lsp.goToDefinition(path, line, character)}
            className={action}
          >
            {LSP_COPY.card.definition}
          </button>
          <button
            type='button'
            aria-expanded={listing}
            onClick={() => setListing(true)}
            className={action}
          >
            {LSP_COPY.card.references}
          </button>
          <span className='ml-auto flex items-center gap-2 pr-1.5'>
            {lsp.approximate && (
              <span
                data-tip={LSP_COPY.card.approximateHint}
                className='rounded bg-warning/12 px-1.5 py-0.5 text-[11px] text-warning'
              >
                {LSP_COPY.card.approximate}
              </span>
            )}
            <span className='kbd-chip py-0.5'>{LSP_COPY.card.hold}</span>
          </span>
        </div>
      )}
    </motion.div>
  );
}
