import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { useQuery } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import type { LspBinding } from '@/hooks/use-lsp';
import type { LspLocation } from '@/lib/bindings.gen';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';

import { LSP_COPY } from '@/constants';

/** How long the pointer rests on a name before the card asks the server. */
const HOVER_DELAY_MS = 350;
/** How long the card stays after the pointer leaves, so the pointer can move onto it. */
const LEAVE_GRACE_MS = 180;
const CARD_WIDTH = 440;

type TokenInfo = {
  lineNumber: number;
  lineCharStart: number;
  tokenText: string;
  tokenElement: HTMLElement;
  side?: 'additions' | 'deletions';
};

type Anchor = { path: string; line: number; character: number; rect: DOMRect };

const WORD = /[\p{L}\p{N}_$]/u;

/**
 * The column to ask about. A token is often one name, but it can hold punctuation too. Then the
 * pointer's place along the token picks the character, which is right for a monospace font.
 */
function columnOf(token: TokenInfo, clientX: number) {
  const text = token.tokenText;
  const rect = token.tokenElement.getBoundingClientRect();
  const ratio = rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
  const guess = Math.min(text.length - 1, Math.max(0, Math.floor(ratio * text.length)));
  if (WORD.test(text[guess] ?? '')) return token.lineCharStart + guess;
  const first = Array.from(text).findIndex((ch) => WORD.test(ch));
  return first < 0 ? null : token.lineCharStart + first;
}

function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        // Documentation links point at files or pages. They stay as text.
        a: ({ children: label }) => <span className='text-info'>{label}</span>,
        pre: ({ children: code }) => (
          <pre className='my-0 overflow-x-auto rounded-lg surface-well px-3 py-2 font-mono text-[12px] leading-5 whitespace-pre-wrap'>
            {code}
          </pre>
        ),
        code: ({ children: code, className }) => (
          <code className={cn('font-mono text-[12px]', !className && 'rounded bg-white/6 px-1')}>
            {code}
          </code>
        ),
        p: ({ children: text }) => <p className='mt-2 leading-5 text-foreground-muted'>{text}</p>
      }}
    >
      {children}
    </ReactMarkdown>
  );
}

type CardProps = {
  anchor: Anchor;
  lsp: LspBinding;
  repoKey: string;
  onEnter: () => void;
  onLeave: () => void;
  onClose: () => void;
};

function SymbolCard({ anchor, lsp, repoKey, onEnter, onLeave, onClose }: CardProps) {
  const { path, line, character, rect } = anchor;
  const hover = useQuery({
    queryKey: [...queryKeys.lspHover(null, repoKey, path, line, character)],
    queryFn: () => lsp.hover(path, line, character),
    staleTime: 60_000,
    retry: false
  });
  const [listing, setListing] = useState(false);
  const references = useQuery({
    queryKey: [...queryKeys.lspReferences(null, repoKey, path, line, character)],
    queryFn: () => lsp.references(path, line, character),
    enabled: listing,
    staleTime: 60_000,
    retry: false
  });
  // Place the card under the name, or above it when there is no room below.
  const below = rect.bottom + 8;
  const room = window.innerHeight - below;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - CARD_WIDTH - 8));
  const style =
    room > 220
      ? { top: below, left, width: CARD_WIDTH }
      : { bottom: window.innerHeight - rect.top + 8, left, width: CARD_WIDTH };
  // Nothing to say: no card at all.
  const empty = hover.isSuccess && hover.data === null;
  useEffect(() => {
    if (empty || hover.isError) onClose();
  }, [empty, hover.isError, onClose]);
  if (empty || hover.isError) return null;

  const link = 'rounded-md px-2 py-1 font-medium text-info transition-colors hover:bg-surface-3';
  return createPortal(
    <div
      role='tooltip'
      style={style}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      className='surface-popup fixed z-50 flex max-h-[340px] flex-col overflow-hidden rounded-xl text-[13px]'
    >
      <div className='min-h-0 flex-1 overflow-y-auto p-3'>
        {hover.isPending ? (
          <p className='text-foreground-subtle'>{LSP_COPY.card.loading}</p>
        ) : (
          hover.data && <Markdown>{hover.data.markdown}</Markdown>
        )}
        {listing && (
          <div className='mt-2 border-t border-line-subtle pt-2'>
            {references.isPending && (
              <p className='text-xs text-foreground-subtle'>{LSP_COPY.card.loading}</p>
            )}
            {references.data && <ReferenceList places={references.data} onOpen={lsp.open} />}
          </div>
        )}
      </div>
      {hover.data && (
        <div className='flex shrink-0 items-center gap-1 border-t border-line-subtle bg-surface-2 px-1.5 py-1.5 text-xs'>
          <button
            type='button'
            onClick={() => void lsp.goToDefinition(path, line, character)}
            className={link}
          >
            {LSP_COPY.card.definition}
          </button>
          <button type='button' onClick={() => setListing(true)} className={link}>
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
    </div>,
    document.body
  );
}

function ReferenceList({
  places,
  onOpen
}: {
  places: LspLocation[];
  onOpen: (place: LspLocation) => void;
}): ReactNode {
  if (places.length === 0) {
    return <p className='text-xs text-foreground-subtle'>{LSP_COPY.card.noReferences}</p>;
  }
  return (
    <>
      <p className='mb-1 text-xs text-foreground-subtle'>
        {LSP_COPY.card.referencesTitle(places.length)}
      </p>
      <ul className='flex flex-col'>
        {places.slice(0, 12).map((place) => (
          <li key={`${place.path}:${place.line}:${place.character}`}>
            <button
              type='button'
              onClick={() => onOpen(place)}
              className='flex w-full flex-col rounded-md px-2 py-1 text-left hover:bg-white/6'
            >
              <span className='truncate font-mono text-[11.5px] text-foreground-muted'>
                {place.relative ?? place.path}:{place.line + 1}
              </span>
              <span className='truncate font-mono text-[12px]'>{place.preview}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Hover cards and Ctrl or Cmd click on the names in a diff. It returns the three token handlers
 * for the diff options, and the card to render. Without a binding it does nothing.
 */
export function useSymbolInteraction(lsp: LspBinding | undefined, path: string, gitRef: string) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const enterTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lspRef = useRef(lsp);
  // Handlers are stable, so they read the latest binding through a ref set after each render.
  useEffect(() => {
    lspRef.current = lsp;
  });
  const hovered = useRef<HTMLElement | null>(null);

  const cancel = useCallback(() => {
    clearTimeout(enterTimer.current);
    clearTimeout(leaveTimer.current);
  }, []);
  const close = useCallback(() => {
    cancel();
    setAnchor(null);
  }, [cancel]);
  const scheduleClose = useCallback(() => {
    clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => setAnchor(null), LEAVE_GRACE_MS);
  }, []);
  const keepOpen = useCallback(() => clearTimeout(leaveTimer.current), []);

  useEffect(() => cancel, [cancel]);

  // A held key shows that the name is a link.
  useEffect(() => {
    const mark = (event: KeyboardEvent) => {
      const element = hovered.current;
      if (!element) return;
      const linkLike = event.metaKey || event.ctrlKey;
      element.style.cursor = linkLike ? 'pointer' : '';
      element.style.textDecoration = linkLike ? 'underline' : '';
    };
    window.addEventListener('keydown', mark);
    window.addEventListener('keyup', mark);
    return () => {
      window.removeEventListener('keydown', mark);
      window.removeEventListener('keyup', mark);
    };
  }, []);

  const onTokenEnter = useCallback(
    (token: TokenInfo, event: PointerEvent) => {
      const binding = lspRef.current;
      if (!binding || token.side === 'deletions') return;
      hovered.current = token.tokenElement;
      const linkLike = event.metaKey || event.ctrlKey;
      token.tokenElement.style.cursor = linkLike ? 'pointer' : '';
      token.tokenElement.style.textDecoration = linkLike ? 'underline' : '';
      const character = columnOf(token, event.clientX);
      if (character === null) return;
      cancel();
      enterTimer.current = setTimeout(() => {
        void binding.canAsk(path).then((ok) => {
          if (!ok) return;
          setAnchor({
            path,
            line: token.lineNumber - 1,
            character,
            rect: token.tokenElement.getBoundingClientRect()
          });
        });
      }, HOVER_DELAY_MS);
    },
    [cancel, path]
  );

  const onTokenLeave = useCallback(
    (token: TokenInfo) => {
      token.tokenElement.style.cursor = '';
      token.tokenElement.style.textDecoration = '';
      hovered.current = null;
      clearTimeout(enterTimer.current);
      scheduleClose();
    },
    [scheduleClose]
  );

  const onTokenClick = useCallback(
    (token: TokenInfo, event: MouseEvent) => {
      const binding = lspRef.current;
      if (!binding || token.side === 'deletions' || !(event.metaKey || event.ctrlKey)) return;
      const character = columnOf(token, event.clientX);
      if (character === null) return;
      event.preventDefault();
      close();
      void binding.canAsk(path).then((ok) => {
        if (ok) void binding.goToDefinition(path, token.lineNumber - 1, character);
      });
    },
    [close, path]
  );

  const card =
    lsp && anchor ? (
      <SymbolCard
        key={`${anchor.line}:${anchor.character}`}
        anchor={anchor}
        lsp={lsp}
        repoKey={gitRef}
        onEnter={keepOpen}
        onLeave={scheduleClose}
        onClose={close}
      />
    ) : null;

  return { onTokenEnter, onTokenLeave, onTokenClick, card, active: Boolean(lsp) };
}
