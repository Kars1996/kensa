import { createFileRoute } from '@tanstack/react-router';

import { MrListPage } from '@/components/global/mr-list-page';

import { COPY } from '@/constants';

export const Route = createFileRoute('/mentions/')({ component: Page });

function Page() {
  return <MrListPage title={COPY.sidebar.mentions} pick={(row) => row.mentioned === true} />;
}
