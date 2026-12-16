import { useEffect, useState } from 'react';

/** `true` when the window is at least `width` pixels wide. It follows the window as it resizes. */
export function useWideScreen(width = 1280) {
  const [wide, setWide] = useState(() => window.innerWidth >= width);
  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= width);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [width]);
  return wide;
}
