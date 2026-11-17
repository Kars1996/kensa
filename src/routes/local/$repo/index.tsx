import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/local/$repo/')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/local/$repo/changes', params });
  }
});
