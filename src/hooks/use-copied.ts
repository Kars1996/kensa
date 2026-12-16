import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Copy text to the clipboard and show a short "Copied" state. `copied` is `true` for a moment
 * after a copy, or the `tag` given to `copy` when one control needs to tell the copies apart.
 */
export function useCopied<T = true>(ms = 1500) {
  const [copied, setCopied] = useState<T | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = useCallback(
    (text: string, tag?: T) => {
      void navigator.clipboard.writeText(text).then(() => {
        setCopied(tag ?? (true as T));
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(null), ms);
      });
    },
    [ms]
  );
  return [copied, copy] as const;
}
