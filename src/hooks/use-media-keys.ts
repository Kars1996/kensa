import { useEffect, useRef, useState, type FocusEvent } from 'react';

// Inputs where a key means a letter. A slider or a check box does not take letters.
const TEXT_INPUT = /^(text|search|url|email|password|number|tel)$/;

/**
 * Keys for a viewer, on while the pointer is over it or focus is inside it. The handler returns
 * `true` for a key it used. That key is then kept from the shortcuts of the page, such as `[` and
 * `]` for the next file, and from the browser. Keys with Ctrl, Cmd or Alt always pass through.
 * Spread `props` on the viewer's root element, which needs `tabIndex={0}` to take focus.
 */
export function useMediaKeys(handler: (event: KeyboardEvent) => boolean) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const active = hovered || focused;
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        const text =
          target.isContentEditable ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          (target instanceof HTMLInputElement && TEXT_INPUT.test(target.type));
        if (text) return;
      }
      if (latest.current(event)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    // The capture phase on the window runs before the shortcuts of the page.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);
  const props = {
    onPointerEnter: () => setHovered(true),
    onPointerLeave: () => setHovered(false),
    onFocus: () => setFocused(true),
    onBlur: (event: FocusEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
    }
  };
  return { active, props };
}
