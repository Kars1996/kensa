import { useEffect, useState } from 'react';

import { createPortal } from 'react-dom';

type Elements = { reference: Element; floating: Element } | null;

/**
 * An invisible triangle between the pointer and an open submenu. Moving diagonally from a submenu's
 * trigger to its popup crosses the other rows, which would close the submenu. The triangle catches
 * the pointer on the way, so the path to the popup is forgiving and the rows underneath stay quiet.
 * It follows the pointer, so the shorter the way left, the thinner it gets.
 */
export function SafeAreaOverlay({ getElements }: { getElements: () => Elements }) {
  const [polygon, setPolygon] = useState<string | null>(null);

  useEffect(() => {
    const update = (event: PointerEvent) => {
      const found = getElements();
      if (!found) return setPolygon(null);
      const from = found.reference.getBoundingClientRect();
      const to = found.floating.getBoundingClientRect();
      const toTheRight = to.left >= from.right - 1;
      const toTheLeft = to.right <= from.left + 1;
      if (!toTheRight && !toTheLeft) return setPolygon(null);
      // Inside the popup or the gap's far side there is nothing to protect.
      const insidePopup =
        event.clientX >= to.left &&
        event.clientX <= to.right &&
        event.clientY >= to.top &&
        event.clientY <= to.bottom;
      if (insidePopup) return setPolygon(null);
      const edge = toTheRight ? to.left : to.right;
      // The pointer is kept inside the trigger row so the triangle never starts outside it.
      const x = Math.min(Math.max(event.clientX, from.left), from.right);
      const y = Math.min(Math.max(event.clientY, from.top), from.bottom);
      setPolygon(`polygon(${x}px ${y}px, ${edge}px ${to.top}px, ${edge}px ${to.bottom}px)`);
    };
    document.addEventListener('pointermove', update);
    return () => document.removeEventListener('pointermove', update);
  }, [getElements]);

  if (!polygon) return null;
  return createPortal(
    <div
      aria-hidden
      data-slot='safe-area'
      className='pointer-events-auto fixed inset-0 z-[60]'
      style={{ clipPath: polygon }}
    />,
    document.body
  );
}

/** The trigger and popup of the submenu that is open now, the deepest one if several are. */
export function openSubmenuElements(triggerSlot: string): Elements {
  const triggers = document.querySelectorAll(`[data-slot=${triggerSlot}][data-popup-open]`);
  const reference = triggers[triggers.length - 1];
  const id = reference?.getAttribute('aria-controls');
  const floating = id ? document.getElementById(id) : null;
  return reference && floating ? { reference, floating } : null;
}
