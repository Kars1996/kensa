import { createFileRoute } from '@tanstack/react-router';
import { FaPlus } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import { useShellActions } from '@/lib/shell-context';

import { COPY } from '@/constants';

export const Route = createFileRoute('/inbox/')({ component: InboxPage });

function InboxPage() {
  const { addLocalRepo } = useShellActions();
  return (
    <section className='p-4'>
      <h1 className='text-lg font-semibold'>{COPY.inbox.title}</h1>
      <p className='mt-2 text-foreground-muted'>{COPY.inbox.empty}</p>
      <Button variant='secondary' className='mt-4' onClick={addLocalRepo}>
        <FaPlus size={11} />
        {COPY.localRepo.add}
      </Button>
    </section>
  );
}
