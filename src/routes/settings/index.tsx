import { createFileRoute } from '@tanstack/react-router';

import { COPY } from '@/constants';

export const Route = createFileRoute('/settings/')({ component: SettingsPage });

function SettingsPage() {
  return (
    <section className='p-4'>
      <h1 className='text-lg font-semibold'>{COPY.sidebar.settings}</h1>
    </section>
  );
}
