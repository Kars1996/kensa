import { Link } from '@tanstack/react-router';
import { FaCode } from 'react-icons/fa';

import type { LspStatus } from '@/lib/bindings.gen';
import { cn } from '@/lib/utils';

import { LSP_COPY } from '@/constants';

/** The sentence that says what the status means and what to do about it. */
export function statusSentence(status: LspStatus) {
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

/** A small chip in the diff toolbar. It says whether hover and go to definition work here. */
export function LspChip({ status }: { status: LspStatus | null }) {
  if (!status) return null;
  const label =
    status.state === 'ready'
      ? LSP_COPY.chip.ready
      : status.state === 'approximate'
        ? LSP_COPY.chip.approximate
        : status.state === 'disabled'
          ? LSP_COPY.chip.off
          : LSP_COPY.chip.unavailable;
  const tip =
    status.state === 'ready'
      ? `${statusSentence(status)} ${LSP_COPY.hint}`
      : statusSentence(status);
  return (
    <Link
      to='/settings/language-servers'
      data-tip={tip}
      className={cn(
        'inline-flex h-[30px] items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium ring-1 transition-colors',
        status.state === 'ready' && 'text-foreground-muted ring-white/8 hover:text-foreground',
        status.state === 'approximate' && 'bg-warning/12 text-warning ring-warning/30',
        status.state !== 'ready' &&
          status.state !== 'approximate' &&
          'text-foreground-subtle ring-white/8 hover:text-foreground-muted'
      )}
    >
      <FaCode size={11} />
      {label}
    </Link>
  );
}
