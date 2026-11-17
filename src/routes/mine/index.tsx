import { createFileRoute } from '@tanstack/react-router';

import { MrListPage } from '@/components/global/mr-list-page';

import { COPY } from '@/constants';

export const Route = createFileRoute('/mine/')({ component: Page });

function Page() {
  return <MrListPage title={COPY.sidebar.mine} pick={(row) => row.reason === 'mine'} />;
}
