import { useEffect, useState } from 'react';

type Tip = { text: string; x: number; y: number; below: boolean };

// Wait this long before the first tip. Moving to a neighbour within `QUICK_MS` shows it at once.
const DELAY_MS = 450;
const QUICK_MS = 300;
const EDGE = 150;

/**
 * One tooltip for the whole app. Any element with `data-tip` gets it on hover or keyboard focus.
 * A single listener and a single element, so a table of a thousand rows pays nothing for it.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);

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
      const text = element.dataset.tip;
      if (!text) return;
      const rect = element.getBoundingClientRect();
      const x = Math.min(Math.max(rect.left + rect.width / 2, EDGE), window.innerWidth - EDGE);
      const below = rect.top < 48;
      setTip({ text, x, y: below ? rect.bottom + 6 : rect.top - 6, below });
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

  if (!tip) return null;
  return (
    <div
      role='tooltip'
      style={{
        left: tip.x,
        top: tip.y,
        transform: tip.below ? 'translateX(-50%)' : 'translate(-50%, -100%)'
      }}
      className='kensa-tip pointer-events-none fixed z-[90] max-w-[300px] rounded-md bg-[#2A2A28] px-2 py-1 text-xs leading-4 whitespace-pre-line text-foreground shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-white)_10%,transparent),0_8px_24px_rgba(0,0,0,0.45)]'
    >
      {tip.text}
    </div>
  );
}
