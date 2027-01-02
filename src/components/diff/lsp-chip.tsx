import { Link } from '@tanstack/react-router';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { FaCode } from 'react-icons/fa';

import type { LspStatus } from '@/lib/bindings.gen';
import { cn } from '@/lib/utils';

import { LSP_COPY } from '@/constants';

/** The sentence that says what the status means and what to do about it. */
function statusSentence(status: LspStatus) {
  const copy = LSP_COPY.status;
  const server = status.server ?? '';
  switch (status.state) {
    case 'ready':
      return copy.ready(server);
    case 'approximate':
      return copy.approximate(server);
    case 'disabled':
      return copy.disabled;
    case 'noLanguage':
      return copy.noLanguage;
    case 'notInstalled':
      return copy.notInstalled(server, status.command ?? '');
    case 'noClone':
      return copy.noClone;
    case 'failed':
      return [copy.failed(server), status.detail].filter(Boolean).join(' ');
  }
}

function labelOf(status: LspStatus) {
  if (status.state === 'ready') return LSP_COPY.chip.ready;
  if (status.state === 'approximate') return LSP_COPY.chip.approximate;
  if (status.state === 'disabled') return LSP_COPY.chip.off;
  return LSP_COPY.chip.unavailable;
}

/** The colour of the dot: on, on but rough, broken, or simply not set up. */
function dotOf(status: LspStatus) {
  if (status.state === 'ready') return 'bg-positive';
  if (status.state === 'approximate') return 'bg-warning';
  if (status.state === 'failed') return 'bg-negative';
  return 'bg-foreground-subtle';
}

type Props = {
  status: LspStatus | null;
  /** `sm` sits in a row of small controls, such as a pane header. */
  size?: 'md' | 'sm';
};

/**
 * A small chip that says whether hover and go to definition work here. It grows in from nothing
 * once the status is known, so the controls next to it do not jump.
 */
export function LspChip({ status, size = 'md' }: Props) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {status && (
        <motion.span
          key='lsp-chip'
          initial={{ opacity: 0, width: 0 }}
          animate={{ opacity: 1, width: 'auto' }}
          exit={{ opacity: 0, width: 0 }}
          transition={{ duration: reduce ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
          className='inline-flex shrink-0 overflow-hidden'
        >
          <Link
            to='/settings/language-servers'
            data-tip={
              status.state === 'ready'
                ? `${statusSentence(status)} ${LSP_COPY.hint}`
                : statusSentence(status)
            }
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg font-medium whitespace-nowrap ring-1 ring-inset transition-colors outline-none focus-visible:ring-info/50',
              size === 'md' ? 'h-[30px] px-2.5 text-[12.5px]' : 'h-6 px-2 text-xs',
              status.state === 'approximate'
                ? 'bg-warning/12 text-warning ring-warning/30'
                : 'text-foreground-muted ring-line hover:text-foreground hover:ring-line-strong'
            )}
          >
            <FaCode size={size === 'md' ? 11 : 10} />
            <span className='@max-xl/toolbar:sr-only'>{labelOf(status)}</span>
            <span aria-hidden className={cn('size-1.5 rounded-full', dotOf(status))} />
          </Link>
        </motion.span>
      )}
    </AnimatePresence>
  );
}
