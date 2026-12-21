import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { AnimatePresence } from 'motion/react';

import type { LspBinding } from '@/hooks/use-lsp';

import { SymbolCard, type SymbolAnchor } from './symbol-card';

/** How long the pointer rests on a name before the card asks the server. */
const HOVER_DELAY_MS = 350;
/** How long the card stays after the pointer leaves, so the pointer can move onto it. */
const LEAVE_GRACE_MS = 180;

type TokenInfo = {
  lineNumber: number;
  lineCharStart: number;
  tokenText: string;
  tokenElement: HTMLElement;
  side?: 'additions' | 'deletions';
};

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

/**
 * Hover cards and Ctrl or Cmd click on the names in a diff. It returns the three token handlers
 * for the diff options, and the card to render. Without a binding it does nothing.
 */
export function useSymbolInteraction(lsp: LspBinding | undefined, path: string) {
  const [anchor, setAnchor] = useState<SymbolAnchor | null>(null);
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

  const card = lsp
    ? createPortal(
        <AnimatePresence>
          {anchor && (
            <SymbolCard
              key={`${anchor.line}:${anchor.character}`}
              anchor={anchor}
              lsp={lsp}
              onEnter={keepOpen}
              onLeave={scheduleClose}
              onClose={close}
            />
          )}
        </AnimatePresence>,
        document.body
      )
    : null;

  return { onTokenEnter, onTokenLeave, onTokenClick, card, active: Boolean(lsp) };
}
