import { createFileRoute } from '@tanstack/react-router';

import { PageStub } from '@/components/global/page-stub';

import { COPY } from '@/constants';

export const Route = createFileRoute('/flagged/')({ component: Page });

function Page() {
  return <PageStub title={COPY.sidebar.flagged} />;
}
