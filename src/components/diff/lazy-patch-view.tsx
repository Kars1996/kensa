import { lazy, Suspense, type ComponentProps } from 'react';

// The diff renderer and its WebAssembly highlighter load after the page has painted.
const Lazy = lazy(() => import('./patch-view'));

export function PatchView(props: ComponentProps<typeof Lazy>) {
  return (
    <Suspense fallback={null}>
      <Lazy {...props} />
    </Suspense>
  );
}
