import { useEffect, useRef, useState } from 'react';

import { reducedMotionNow } from '@/lib/display';

/**
 * A number that counts to its new value instead of jumping. Pair it with tabular digits and a
 * fixed width so the text does not move. With reduced motion it jumps in the next frame.
 */
export function useCountTween(value: number, duration = 220) {
  const [shown, setShown] = useState(value);
  // Where the count is now, so a change in mid-count carries on from there.
  const at = useRef(value);
  useEffect(() => {
    const start = at.current;
    if (start === value) return;
    const reduced = reducedMotionNow();
    const began = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = reduced ? 1 : Math.min(1, (now - began) / duration);
      const eased = 1 - (1 - progress) ** 3;
      at.current = progress === 1 ? value : Math.round(start + (value - start) * eased);
      setShown(at.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return shown;
}
