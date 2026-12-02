import { useSyncExternalStore } from 'react';

import { AnimatePresence, motion } from 'motion/react';

import { TIP_SURFACE } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

type Toast = {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  /** More buttons after `action`, such as "Show in folder". */
  more?: Array<{ label: string; run: () => void }>;
  tone?: 'error';
  /** How long it stays, in milliseconds. */
  ms?: number;
};

const SHOWN_MS = 6000;

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () => toasts;

function dismiss(id: number) {
  toasts = toasts.filter((item) => item.id !== id);
  emit();
}

/** Show a short message at the bottom of the window. It goes away by itself. */
<<<<<<< HEAD
export function toast(text: string, options: Pick<Toast, 'action' | 'tone' | 'ms'> = {}) {
=======
export function toast(text: string, options: Pick<Toast, 'action' | 'more' | 'tone'> = {}) {
>>>>>>> 7525fda (feat: work on this, handover note and AI comment judge in the UI)
  const id = nextId++;
  toasts = [...toasts.slice(-2), { id, text, ...options }];
  emit();
  window.setTimeout(() => dismiss(id), options.ms ?? SHOWN_MS);
  return id;
}

/** The place the messages of `toast()` show. Mount it once, in the root route. */
export function Toaster() {
  const items = useSyncExternalStore(subscribe, snapshot, snapshot);
  return (
    <div
      aria-live='polite'
      className='pointer-events-none fixed inset-x-0 bottom-4 z-[95] flex flex-col items-center gap-2'
    >
      <AnimatePresence initial={false}>
        {items.map((item) => (
          <motion.div
            key={item.id}
            layout
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              TIP_SURFACE,
              'pointer-events-auto flex max-w-[min(520px,calc(100vw-32px))] items-center gap-3 px-3 py-2 text-[13px] leading-5',
              item.tone === 'error' && 'text-negative'
            )}
          >
            <span className='min-w-0 [overflow-wrap:anywhere]'>{item.text}</span>
            {[...(item.action ? [item.action] : []), ...(item.more ?? [])].map((action) => (
              <button
                key={action.label}
                type='button'
                onClick={() => {
                  action.run();
                  dismiss(item.id);
                }}
                className='shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium text-foreground underline-offset-2 hover:bg-surface-3 hover:underline'
              >
                {action.label}
              </button>
            ))}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
