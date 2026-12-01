import type { ReactNode } from 'react';

import { Link } from '@tanstack/react-router';

import { Button } from '@/components/ui/button';

import { COPY } from '@/constants';
import type { IssuesView } from '@/constants/settings';

function Centered({
  title,
  body,
  children
}: {
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  return (
    <div role='status' className='flex flex-col items-center gap-3 px-6 py-16 text-center'>
      <h2 className='text-[15px] font-semibold tracking-tight'>{title}</h2>
      {body && <p className='max-w-sm text-[13px] leading-5 text-foreground-muted'>{body}</p>}
      {children && <div className='mt-1 flex flex-wrap justify-center gap-2'>{children}</div>}
    </div>
  );
}

/** No account with issues is connected. */
export function NoHostState({ fixtures }: { fixtures?: ReactNode }) {
  const copy = COPY.issues.states;
  return (
    <Centered title={copy.noHostTitle} body={copy.noHostBody}>
      <Button nativeButton={false} render={<Link to='/settings/connections' />}>
        {copy.connect}
      </Button>
      {fixtures}
    </Centered>
  );
}

/** The list is empty. It says whether that is the filters, or really nothing. */
export function EmptyState({
  filtered,
  scope,
  onClear,
  onCreate
}: {
  filtered: boolean;
  scope: IssuesView['scope'];
  onClear: () => void;
  onCreate: () => void;
}) {
  const copy = COPY.issues.states;
  if (filtered) {
    return (
      <Centered title={copy.noMatchTitle}>
        <Button variant='secondary' onClick={onClear}>
          {copy.clearFilters}
        </Button>
      </Centered>
    );
  }
  const assigned = scope === 'assigned';
  return (
    <Centered
      title={assigned ? copy.emptyAssignedTitle : copy.emptyTitle}
      body={assigned ? copy.emptyAssignedBody : copy.emptyBody}
    >
      <Button onClick={onCreate}>{copy.create}</Button>
    </Centered>
  );
}

/** A friendly failure. A host that does not do issues yet says which one it is. */
export function ErrorState({
  unsupportedHost,
  message,
  onRetry,
  extra
}: {
  unsupportedHost: string | null;
  message: string;
  onRetry: () => void;
  extra?: ReactNode;
}) {
  const copy = COPY.issues.states;
  return (
    <Centered
      title={unsupportedHost ? copy.unsupported(unsupportedHost) : copy.errorTitle}
      body={unsupportedHost ? copy.noHostBody : message}
    >
      <Button variant='secondary' onClick={onRetry}>
        {copy.retry}
      </Button>
      {extra}
    </Centered>
  );
}
