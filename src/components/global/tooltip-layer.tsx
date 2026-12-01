import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { TIP_SURFACE, TipKeys } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

type Tip = { text: string; keys: string | null; x: number; top: number; bottom: number };

// Wait this long before the first tip. Moving to a neighbour within `QUICK_MS` shows it at once.
const DELAY_MS = 450;
const QUICK_MS = 300;
// The space kept between a tip and the edge of the window.
const MARGIN = 8;

const KEY_WORDS = new Set([
  'Ctrl',
  'Shift',
  'Alt',
  'Cmd',
  'Mod',
  'Esc',
  'Enter',
  'Space',
  'Tab',
  'Left',
  'Right',
  'Up',
  'Down'
]);

/** A shortcut in the last brackets of a tip, such as `Hide files (Ctrl B)`, split from its label. */
function splitKeys(text: string, keys: string | undefined) {
  if (keys) return { text, keys };
  const match = /^(.*\S)\s+\(([^()]{1,24})\)$/s.exec(text);
  if (!match) return { text, keys: null };
  const tokens = (match[2] ?? '').split(/[\s+]+/).filter(Boolean);
  const isKey = (token: string) => KEY_WORDS.has(token) || [...token].length === 1;
  if (tokens.length > 4 || !tokens.every(isKey)) return { text, keys: null };
  return { text: match[1] ?? text, keys: tokens.join(' ') };
}

/**
 * One tooltip for the whole app. Any element with `data-tip` gets it on hover or keyboard focus.
 * `data-tip-keys` adds key caps. A single listener and a single element, so a table of a thousand
 * rows pays nothing for it. Rich tips with content use `RichTooltip` from `@/components/ui/tooltip`.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer = 0;
    let current: HTMLElement | null = null;
    let hiddenAt = 0;

    const hide = () => {
      window.clearTimeout(timer);
      current = null;
      hiddenAt = Date.now();
      setTip((value) => (value === null ? value : null));
    };
    const show = (element: HTMLElement) => {
      const raw = element.dataset.tip;
      if (!raw) return;
      const rect = element.getBoundingClientRect();
      setTip({
        ...splitKeys(raw, element.dataset.tipKeys),
        x: rect.left + rect.width / 2,
        top: rect.top - 6,
        bottom: rect.bottom + 6
      });
    };
    const target = (event: Event) =>
      event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null;

    const onOver = (event: PointerEvent) => {
      const element = target(event);
      if (element === current) return;
      hide();
      if (!element) return;
      current = element;
      const wait = Date.now() - hiddenAt < QUICK_MS ? 0 : DELAY_MS;
      timer = window.setTimeout(() => show(element), wait);
    };
    const onFocus = (event: FocusEvent) => {
      const element = target(event);
      if (element?.matches(':focus-visible')) {
        hide();
        current = element;
        show(element);
      }
    };

    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerdown', hide);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', hide);
    document.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerdown', hide);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', hide);
      document.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  // Place the tip once its size is known: above the element when there is room, else below, and
  // never past the edge of the window.
  useLayoutEffect(() => {
    const element = box.current;
    if (!tip || !element) return;
    const { offsetWidth: width, offsetHeight: height } = element;
    const left = Math.min(Math.max(tip.x - width / 2, MARGIN), window.innerWidth - width - MARGIN);
    const above = tip.top - height >= MARGIN || tip.bottom + height > window.innerHeight - MARGIN;
    element.style.left = `${left}px`;
    element.style.top = `${above ? tip.top - height : tip.bottom}px`;
    element.style.visibility = 'visible';
  }, [tip]);

  if (!tip) return null;
  return (
    <div
      ref={box}
      role='tooltip'
      style={{ left: 0, top: 0, visibility: 'hidden' }}
      className={cn(
        TIP_SURFACE,
        'kensa-tip pointer-events-none fixed z-[90] flex w-max max-w-[300px] items-center gap-2 px-2 py-1 [overflow-wrap:anywhere] whitespace-pre-line'
      )}
    >
      <span className='min-w-0'>{tip.text}</span>
      {tip.keys && <TipKeys keys={tip.keys} />}
    </div>
  );
}
