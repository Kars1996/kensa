import { createFileRoute } from '@tanstack/react-router';

import { COPY } from '@/constants';

export const Route = createFileRoute('/inbox/')({ component: InboxPage });

function InboxPage() {
  return (
    <section className='p-4'>
      <h1 className='text-lg font-semibold'>{COPY.inbox.title}</h1>
      <p className='mt-2 text-foreground-muted'>{COPY.inbox.empty}</p>
    </section>
  );
}
