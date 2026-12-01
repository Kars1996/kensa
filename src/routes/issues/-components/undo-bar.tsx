import { useEffect } from 'react';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

import { COPY } from '@/constants';

/** How long an undo stays on offer. */
const UNDO_MS = 8000;

export type UndoRequest = { id: number; text: string; run: () => void };

/**
 * A line at the bottom that says what just changed and offers to take it back. It is the "confirm"
 * of a change that was made at once, such as a row dropped under another parent. It goes by itself.
 */
export function UndoBar({
  request,
  onDismiss
}: {
  request: UndoRequest | null;
  onDismiss: () => void;
}) {
  const reduce = useReducedMotion();
  const id = request?.id;
  useEffect(() => {
    if (id === undefined) return;
    const timer = window.setTimeout(onDismiss, UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [id, onDismiss]);
  return (
    <AnimatePresence>
      {request && (
        <motion.div
          key={request.id}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: reduce ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
          role='status'
          className='absolute bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-popover py-1.5 pr-1.5 pl-4 text-[13px] shadow-lg ring-1 ring-white/10'
        >
          <span>{request.text}</span>
          <button
            type='button'
            onClick={() => {
              request.run();
              onDismiss();
            }}
            className='h-8 rounded-lg px-3 font-medium text-foreground transition-colors outline-none hover:bg-white/8 focus-visible:ring-2 focus-visible:ring-ring/60'
          >
            {COPY.issues.tree.undo}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
